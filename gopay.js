// GoPay platební brána integrace
// Tento modul zajišťuje komunikaci s GoPay API

class GoPayIntegration {
    constructor(config) {
        this.config = {
            // API endpointy
            apiUrl: config.sandbox 
                ? 'https://gw.sandbox.gopay.com/api' 
                : 'https://gate.gopay.cz/api',
            // JavaScript SDK URL
            jsUrl: config.sandbox
                ? 'https://gw.sandbox.gopay.com/gp-gw/js/embed.js'
                : 'https://gate.gopay.cz/gp-gw/js/embed.js',
            // Backend endpoint pro vytvoření platby
            backendUrl: config.backendUrl || '/api/gopay/create-payment',
            // Backend endpoint pro dotaz na stav platby
            statusUrl: config.statusUrl || '/api/gopay/payment-status',
            // URL pro návrat z platební brány
            returnUrl: config.returnUrl || window.location.origin + '/packages.html?payment=return',
            // URL pro notifikace
            notificationUrl: config.notificationUrl || window.location.origin + '/api/gopay/notification',
            // Jazyk platební brány
            lang: config.lang || 'CS',
            sandbox: config.sandbox || false
        };
        
        this.jsLoaded = false;
        this.loadGoPayScript();
    }

    /**
     * Načte GoPay JavaScript SDK
     */
    loadGoPayScript() {
        if (this.jsLoaded || document.querySelector(`script[src="${this.config.jsUrl}"]`)) {
            this.jsLoaded = true;
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.type = 'text/javascript';
            script.src = this.config.jsUrl;
            script.onload = () => {
                this.jsLoaded = true;
                console.log('✅ GoPay JavaScript SDK načten');
                resolve();
            };
            script.onerror = () => {
                console.error('❌ Chyba při načítání GoPay JavaScript SDK');
                reject(new Error('Nepodařilo se načíst GoPay SDK'));
            };
            document.head.appendChild(script);
        });
    }

    /**
     * Vytvoří platbu přes backend
     * @param {Object} paymentData - Data platby (amount, currency, order_number, plan, etc.)
     * @returns {Promise<Object>} - Odpověď s gw_url a payment_id
     */
    async createPayment(paymentData) {
        try {
            const user = window.firebaseAuth && window.firebaseAuth.currentUser;
            if (!user) {
                throw new Error('Uživatel není přihlášen');
            }

            // Získat ID token pro autentizaci
            const idToken = await user.getIdToken();

            const response = await fetch(this.config.backendUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${idToken}`
                },
                body: JSON.stringify({
                    amount: paymentData.amount,
                    currency: paymentData.currency || 'CZK',
                    order_number: paymentData.order_number,
                    plan: paymentData.plan,
                    payer: {
                        contact: {
                            email: user.email || paymentData.email,
                            first_name: paymentData.first_name,
                            last_name: paymentData.last_name,
                            phone_number: paymentData.phone_number
                        }
                    },
                    callback: {
                        return_url: this.config.returnUrl,
                        notification_url: this.config.notificationUrl
                    },
                    lang: this.config.lang,
                    order_description: paymentData.order_description || `Balíček ${paymentData.plan}`
                })
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({ message: 'Chyba při vytváření platby' }));
                throw new Error(error.message || `HTTP ${response.status}`);
            }

            const result = await response.json();
            return result;
        } catch (error) {
            console.error('❌ Chyba při vytváření platby:', error);
            throw error;
        }
    }

    /**
     * Získá stav platby přes backend
     * @param {string} paymentId - ID platby
     * @returns {Promise<Object>} - Stav platby
     */
    async getPaymentStatus(paymentId) {
        try {
            const user = window.firebaseAuth && window.firebaseAuth.currentUser;
            if (!user) {
                throw new Error('Uživatel není přihlášen');
            }

            const idToken = await user.getIdToken();

            const response = await fetch(`${this.config.statusUrl}?id=${paymentId}`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${idToken}`
                }
            });

            if (!response.ok) {
                const error = await response.json().catch(() => ({ message: 'Chyba při dotazu na stav platby' }));
                throw new Error(error.message || `HTTP ${response.status}`);
            }

            const result = await response.json();
            return result;
        } catch (error) {
            console.error('❌ Chyba při dotazu na stav platby:', error);
            throw error;
        }
    }

    /**
     * Vyvolá inline platební bránu
     * @param {string} gwUrl - URL platební brány
     * @param {Function} callback - Callback funkce pro zpracování výsledku
     */
    async openInlineGateway(gwUrl, callback) {
        try {
            // Zajistit, že je SDK načteno
            await this.loadGoPayScript();

            if (typeof _gopay === 'undefined') {
                throw new Error('GoPay SDK není k dispozici');
            }

            // Vyvolat inline bránu
            _gopay.checkout({
                gatewayUrl: gwUrl,
                inline: true
            }, async (checkoutResult) => {
                console.log('📦 Výsledek platební brány:', checkoutResult);
                
                // Získat ID platby z return_url
                const returnUrl = new URL(checkoutResult.url);
                const paymentId = new URLSearchParams(returnUrl.search).get('id');
                
                if (paymentId) {
                    // Získat aktuální stav platby
                    try {
                        const status = await this.getPaymentStatus(paymentId);
                        if (callback) {
                            callback(status, checkoutResult);
                        }
                    } catch (error) {
                        console.error('❌ Chyba při získávání stavu platby:', error);
                        if (callback) {
                            callback(null, checkoutResult, error);
                        }
                    }
                } else {
                    if (callback) {
                        callback(null, checkoutResult);
                    }
                }
            });
        } catch (error) {
            console.error('❌ Chyba při otevírání platební brány:', error);
            throw error;
        }
    }

    /**
     * Vyvolá redirect platební bránu
     * @param {string} gwUrl - URL platební brány
     */
    redirectToGateway(gwUrl) {
        window.location.href = gwUrl;
    }

    /**
     * Zpracuje návrat z platební brány (když se uživatel vrátí na return_url)
     * @returns {Promise<Object|null>} - Stav platby nebo null
     */
    async handleReturn() {
        const urlParams = new URLSearchParams(window.location.search);
        const paymentId = urlParams.get('id');

        if (!paymentId) {
            return null;
        }

        try {
            const status = await this.getPaymentStatus(paymentId);
            return status;
        } catch (error) {
            console.error('❌ Chyba při zpracování návratu:', error);
            return null;
        }
    }

    /**
     * Zpracuje stav platby a vrátí uživatelsky přívětivou zprávu
     * @param {Object} paymentStatus - Stav platby z API
     * @returns {Object} - {success: boolean, message: string, state: string}
     */
    processPaymentStatus(paymentStatus) {
        if (!paymentStatus || !paymentStatus.state) {
            return {
                success: false,
                message: 'Nepodařilo se zjistit stav platby',
                state: 'UNKNOWN'
            };
        }

        const state = paymentStatus.state;
        let success = false;
        let message = '';

        switch (state) {
            case 'PAID':
                success = true;
                message = 'Platba byla úspěšně uhrazena.';
                break;
            case 'AUTHORIZED':
                success = true;
                message = 'Platba byla autorizována a čeká na stržení.';
                break;
            case 'CANCELED':
                success = false;
                message = 'Platba byla zrušena.';
                break;
            case 'TIMEOUTED':
                success = false;
                message = 'Platbě vypršela životnost.';
                break;
            case 'CREATED':
                success = false;
                message = 'Platba nebyla dokončena.';
                break;
            case 'PAYMENT_METHOD_CHOSEN':
                success = false;
                message = 'Čekáme na výsledek platby. Budete informováni, jakmile bude platba zpracována.';
                break;
            default:
                success = false;
                message = `Stav platby: ${state}`;
        }

        return {
            success,
            message,
            state,
            paymentStatus
        };
    }
}

// Export pro použití v jiných souborech
window.GoPayIntegration = GoPayIntegration;

