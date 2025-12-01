/**
 * GoPay Backend Endpoint
 * 
 * Tento soubor obsahuje backend logiku pro GoPay integraci.
 * Můžete ho použít jako:
 * 1. Firebase Cloud Functions
 * 2. Node.js Express server endpoint
 * 3. Serverless funkce (AWS Lambda, Vercel, atd.)
 * 
 * POŽADAVKY:
 * - Node.js 18+
 * - npm install axios (nebo fetch API)
 * 
 * KONFIGURACE:
 * Nastavte následující proměnné prostředí:
 * - GOPAY_CLIENT_ID - Váš GoPay Client ID
 * - GOPAY_CLIENT_SECRET - Váš GoPay Client Secret
 * - GOPAY_GOID - Váš GoPay GoID (identifikátor e-shopu)
 * - GOPAY_SANDBOX - true/false (použít testovací prostředí)
 */

// ============================================
// FIREBASE CLOUD FUNCTIONS VERSI
// ============================================

/**
 * Firebase Cloud Functions implementace
 * 
 * Instalace:
 * 1. npm install firebase-functions@latest firebase-admin axios
 * 2. Vytvořte functions/index.js a zkopírujte tento kód
 * 3. firebase deploy --only functions
 */

/*
const functions = require('firebase-functions');
const admin = require('firebase-admin');
const axios = require('axios');

admin.initializeApp();

// GoPay konfigurace
const GOPAY_CONFIG = {
    clientId: functions.config().gopay?.client_id || process.env.GOPAY_CLIENT_ID,
    clientSecret: functions.config().gopay?.client_secret || process.env.GOPAY_CLIENT_SECRET,
    goid: functions.config().gopay?.goid || process.env.GOPAY_GOID,
    sandbox: functions.config().gopay?.sandbox === 'true' || process.env.GOPAY_SANDBOX === 'true',
    apiUrl: (functions.config().gopay?.sandbox === 'true' || process.env.GOPAY_SANDBOX === 'true')
        ? 'https://gw.sandbox.gopay.com/api'
        : 'https://gate.gopay.cz/api'
};

// Cache pro tokeny (životnost 30 minut)
let tokenCache = {
    token: null,
    expiresAt: null
};

/**
 * Získá OAuth token od GoPay
 */
async function getGoPayToken() {
    // Zkontrolovat cache
    if (tokenCache.token && tokenCache.expiresAt && Date.now() < tokenCache.expiresAt) {
        return tokenCache.token;
    }

    try {
        const credentials = Buffer.from(`${GOPAY_CONFIG.clientId}:${GOPAY_CONFIG.clientSecret}`).toString('base64');
        
        const response = await axios.post(
            `${GOPAY_CONFIG.apiUrl}/oauth2/token`,
            'scope=payment-all&grant_type=client_credentials',
            {
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${credentials}`
                }
            }
        );

        const { access_token, expires_in } = response.data;
        
        // Uložit do cache (expires_in je v sekundách, odečteme 60 sekund pro bezpečnost)
        tokenCache.token = access_token;
        tokenCache.expiresAt = Date.now() + (expires_in - 60) * 1000;

        return access_token;
    } catch (error) {
        console.error('❌ Chyba při získávání GoPay tokenu:', error.response?.data || error.message);
        throw new Error('Nepodařilo se získat přístupový token od GoPay');
    }
}

/**
 * Vytvoří platbu v GoPay
 */
async function createGoPayPayment(paymentData, userId) {
    try {
        const token = await getGoPayToken();

        const paymentPayload = {
            amount: paymentData.amount,
            currency: paymentData.currency || 'CZK',
            order_number: paymentData.order_number,
            target: {
                type: 'ACCOUNT',
                goid: parseInt(GOPAY_CONFIG.goid)
            },
            payer: paymentData.payer || {
                contact: {
                    email: paymentData.email
                }
            },
            callback: {
                return_url: paymentData.callback?.return_url,
                notification_url: paymentData.callback?.notification_url
            },
            lang: paymentData.lang || 'CS',
            order_description: paymentData.order_description
        };

        const response = await axios.post(
            `${GOPAY_CONFIG.apiUrl}/payments/payment`,
            paymentPayload,
            {
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            }
        );

        // Uložit informace o platbě do Firestore
        if (userId) {
            await admin.firestore()
                .collection('users')
                .doc(userId)
                .collection('payments')
                .doc(response.data.id.toString())
                .set({
                    paymentId: response.data.id,
                    orderNumber: paymentData.order_number,
                    amount: paymentData.amount,
                    currency: paymentData.currency || 'CZK',
                    plan: paymentData.plan,
                    state: response.data.state,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    gwUrl: response.data.gw_url
                });
        }

        return response.data;
    } catch (error) {
        console.error('❌ Chyba při vytváření platby:', error.response?.data || error.message);
        throw error;
    }
}

/**
 * Získá stav platby z GoPay
 */
async function getGoPayPaymentStatus(paymentId) {
    try {
        const token = await getGoPayToken();

        const response = await axios.get(
            `${GOPAY_CONFIG.apiUrl}/payments/payment/${paymentId}`,
            {
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            }
        );

        return response.data;
    } catch (error) {
        console.error('❌ Chyba při dotazu na stav platby:', error.response?.data || error.message);
        throw error;
    }
}

/**
 * Firebase Cloud Function: Vytvoření platby
 */
exports.createPayment = functions.https.onCall(async (data, context) => {
    // Ověřit autentizaci
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'Uživatel musí být přihlášen');
    }

    try {
        const payment = await createGoPayPayment(data, context.auth.uid);
        return payment;
    } catch (error) {
        console.error('❌ Chyba v createPayment:', error);
        throw new functions.https.HttpsError('internal', error.message || 'Nepodařilo se vytvořit platbu');
    }
});

/**
 * Firebase Cloud Function: Dotaz na stav platby
 */
exports.getPaymentStatus = functions.https.onCall(async (data, context) => {
    // Ověřit autentizaci
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'Uživatel musí být přihlášen');
    }

    try {
        const { paymentId } = data;
        if (!paymentId) {
            throw new functions.https.HttpsError('invalid-argument', 'Payment ID je povinný');
        }

        const status = await getGoPayPaymentStatus(paymentId);
        return status;
    } catch (error) {
        console.error('❌ Chyba v getPaymentStatus:', error);
        throw new functions.https.HttpsError('internal', error.message || 'Nepodařilo se získat stav platby');
    }
});

/**
 * HTTP Cloud Function: Notifikace od GoPay
 */
exports.gopayNotification = functions.https.onRequest(async (req, res) => {
    try {
        const paymentId = req.query.id;
        
        if (!paymentId) {
            return res.status(400).json({ error: 'Payment ID chybí' });
        }

        // Získat stav platby
        const paymentStatus = await getGoPayPaymentStatus(paymentId);

        // Najít uživatele podle payment ID v Firestore
        const paymentsRef = admin.firestore().collectionGroup('payments');
        const snapshot = await paymentsRef.where('paymentId', '==', parseInt(paymentId)).get();

        if (!snapshot.empty) {
            const paymentDoc = snapshot.docs[0];
            const paymentData = paymentDoc.data();
            const userId = paymentDoc.ref.parent.parent.id;

            // Aktualizovat stav platby
            await paymentDoc.ref.update({
                state: paymentStatus.state,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                paymentStatus: paymentStatus
            });

            // Pokud je platba úspěšná, aktivovat balíček
            if (paymentStatus.state === 'PAID' && paymentData.plan) {
                const userProfileRef = admin.firestore()
                    .collection('users')
                    .doc(userId)
                    .collection('profile')
                    .doc('profile');

                const now = new Date();
                const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

                await userProfileRef.set({
                    plan: paymentData.plan,
                    planUpdatedAt: admin.firestore.Timestamp.fromDate(now),
                    planPeriodStart: admin.firestore.Timestamp.fromDate(now),
                    planPeriodEnd: admin.firestore.Timestamp.fromDate(periodEnd),
                    planDurationDays: 30,
                    lastPayment: {
                        paymentId: paymentStatus.id,
                        orderNumber: paymentStatus.order_number,
                        amount: paymentStatus.amount,
                        currency: paymentStatus.currency,
                        state: paymentStatus.state,
                        paidAt: admin.firestore.Timestamp.fromDate(now)
                    }
                }, { merge: true });
            }
        }

        res.status(200).json({ success: true });
    } catch (error) {
        console.error('❌ Chyba při zpracování notifikace:', error);
        res.status(500).json({ error: error.message });
    }
});
*/

// ============================================
// EXPRESS.JS / NODE.JS SERVER VERSI
// ============================================

/**
 * Express.js implementace
 * 
 * Instalace:
 * 1. npm install express cors axios
 * 2. node gopay-backend.js
 */

const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());

// GoPay konfigurace - načíst z proměnných prostředí
const GOPAY_CONFIG = {
    clientId: process.env.GOPAY_CLIENT_ID,
    clientSecret: process.env.GOPAY_CLIENT_SECRET,
    goid: process.env.GOPAY_GOID,
    sandbox: process.env.GOPAY_SANDBOX === 'true',
    apiUrl: process.env.GOPAY_SANDBOX === 'true'
        ? 'https://gw.sandbox.gopay.com/api'
        : 'https://gate.gopay.cz/api'
};

// Ověření konfigurace
if (!GOPAY_CONFIG.clientId || !GOPAY_CONFIG.clientSecret || !GOPAY_CONFIG.goid) {
    console.error('❌ Chybí GoPay konfigurace! Nastavte proměnné prostředí:');
    console.error('   GOPAY_CLIENT_ID');
    console.error('   GOPAY_CLIENT_SECRET');
    console.error('   GOPAY_GOID');
    console.error('   GOPAY_SANDBOX (volitelné, true/false)');
    process.exit(1);
}

// Cache pro tokeny
let tokenCache = {
    token: null,
    expiresAt: null
};

/**
 * Získá OAuth token od GoPay
 */
async function getGoPayToken() {
    if (tokenCache.token && tokenCache.expiresAt && Date.now() < tokenCache.expiresAt) {
        return tokenCache.token;
    }

    try {
        const credentials = Buffer.from(`${GOPAY_CONFIG.clientId}:${GOPAY_CONFIG.clientSecret}`).toString('base64');
        
        const response = await axios.post(
            `${GOPAY_CONFIG.apiUrl}/oauth2/token`,
            'scope=payment-all&grant_type=client_credentials',
            {
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${credentials}`
                }
            }
        );

        const { access_token, expires_in } = response.data;
        tokenCache.token = access_token;
        tokenCache.expiresAt = Date.now() + (expires_in - 60) * 1000;

        return access_token;
    } catch (error) {
        console.error('❌ Chyba při získávání GoPay tokenu:', error.response?.data || error.message);
        throw new Error('Nepodařilo se získat přístupový token od GoPay');
    }
}

/**
 * Middleware pro ověření Firebase ID tokenu
 * POZNÁMKA: Pro produkci byste měli ověřit token pomocí Firebase Admin SDK
 */
async function verifyAuthToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Chybí autorizační token' });
    }

    const token = authHeader.split('Bearer ')[1];
    
    // TODO: Ověřit token pomocí Firebase Admin SDK
    // Pro teď jen zkontrolujeme, že token existuje
    req.userId = 'user-id-from-token'; // Mělo by být z ověřeného tokenu
    next();
}

/**
 * Endpoint: Vytvoření platby
 */
app.post('/api/gopay/create-payment', verifyAuthToken, async (req, res) => {
    try {
        const token = await getGoPayToken();

        const paymentPayload = {
            amount: req.body.amount,
            currency: req.body.currency || 'CZK',
            order_number: req.body.order_number,
            target: {
                type: 'ACCOUNT',
                goid: parseInt(GOPAY_CONFIG.goid)
            },
            payer: req.body.payer || {
                contact: {
                    email: req.body.email
                }
            },
            callback: {
                return_url: req.body.callback?.return_url,
                notification_url: req.body.callback?.notification_url
            },
            lang: req.body.lang || 'CS',
            order_description: req.body.order_description
        };

        const response = await axios.post(
            `${GOPAY_CONFIG.apiUrl}/payments/payment`,
            paymentPayload,
            {
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            }
        );

        res.json(response.data);
    } catch (error) {
        console.error('❌ Chyba při vytváření platby:', error.response?.data || error.message);
        res.status(500).json({ 
            error: 'Nepodařilo se vytvořit platbu',
            message: error.response?.data?.errors?.[0]?.message || error.message
        });
    }
});

/**
 * Endpoint: Dotaz na stav platby
 */
app.get('/api/gopay/payment-status', verifyAuthToken, async (req, res) => {
    try {
        const paymentId = req.query.id;
        if (!paymentId) {
            return res.status(400).json({ error: 'Payment ID chybí' });
        }

        const token = await getGoPayToken();

        const response = await axios.get(
            `${GOPAY_CONFIG.apiUrl}/payments/payment/${paymentId}`,
            {
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            }
        );

        res.json(response.data);
    } catch (error) {
        console.error('❌ Chyba při dotazu na stav platby:', error.response?.data || error.message);
        res.status(500).json({ 
            error: 'Nepodařilo se získat stav platby',
            message: error.message
        });
    }
});

/**
 * Endpoint: Notifikace od GoPay
 */
app.get('/api/gopay/notification', async (req, res) => {
    try {
        const paymentId = req.query.id;
        
        if (!paymentId) {
            return res.status(400).json({ error: 'Payment ID chybí' });
        }

        const token = await getGoPayToken();

        const response = await axios.get(
            `${GOPAY_CONFIG.apiUrl}/payments/payment/${paymentId}`,
            {
                headers: {
                    'Accept': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            }
        );

        const paymentStatus = response.data;

        // TODO: Zde byste měli:
        // 1. Najít platbu v databázi podle paymentId
        // 2. Aktualizovat stav platby
        // 3. Pokud je platba PAID, aktivovat balíček uživatele

        console.log('📬 GoPay notifikace:', {
            paymentId,
            state: paymentStatus.state,
            orderNumber: paymentStatus.order_number
        });

        res.status(200).json({ success: true });
    } catch (error) {
        console.error('❌ Chyba při zpracování notifikace:', error);
        res.status(500).json({ error: error.message });
    }
});

// Spustit server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 GoPay backend server běží na portu ${PORT}`);
    console.log(`📦 GoPay prostředí: ${GOPAY_CONFIG.sandbox ? 'SANDBOX (testovací)' : 'PRODUKCE'}`);
    console.log(`🔑 GoID: ${GOPAY_CONFIG.goid}`);
});

module.exports = app;

