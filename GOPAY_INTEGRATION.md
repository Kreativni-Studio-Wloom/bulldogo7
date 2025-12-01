# GoPay Integrace - Návod k nasazení

Tento dokument popisuje, jak nasadit GoPay platební bránu do vašeho e-shopu.

## 📋 Přehled

Integrace GoPay byla implementována pro platbu balíčků. Obsahuje:
- Frontend modul (`gopay.js`) pro komunikaci s GoPay API
- Upravený `packages.js` pro použití GoPay místo simulace
- Backend endpoint (`gopay-backend.js`) pro server-side operace

## 🔧 Požadavky

### Frontend
- Žádné další závislosti (používá se GoPay JavaScript SDK z CDN)

### Backend
- Node.js 18+
- npm balíčky: `express`, `cors`, `axios` (nebo `firebase-functions`, `firebase-admin` pro Firebase)

## 📝 Konfigurace GoPay

1. **Získejte přístupové údaje od GoPay:**
   - Client ID
   - Client Secret
   - GoID (identifikátor vašeho e-shopu)

2. **Kontaktujte GoPay:**
   - Email: integrace@gopay.cz
   - Požádejte o testovací i produkční údaje

## 🚀 Nasazení

### Krok 1: Backend Setup

#### Varianta A: Node.js Express Server

1. Vytvořte nový adresář pro backend:
```bash
mkdir gopay-backend
cd gopay-backend
```

2. Inicializujte npm projekt:
```bash
npm init -y
```

3. Nainstalujte závislosti:
```bash
npm install express cors axios
```

4. Zkopírujte `gopay-backend.js` do adresáře a přejmenujte na `server.js`

5. Nastavte proměnné prostředí:
```bash
export GOPAY_CLIENT_ID="váš-client-id"
export GOPAY_CLIENT_SECRET="váš-client-secret"
export GOPAY_GOID="váš-goid"
export GOPAY_SANDBOX="true"  # nebo "false" pro produkci
export PORT=3000
```

6. Spusťte server:
```bash
node server.js
```

#### Varianta B: Firebase Cloud Functions

1. Nainstalujte Firebase CLI:
```bash
npm install -g firebase-tools
```

2. Přihlaste se:
```bash
firebase login
```

3. Inicializujte Functions:
```bash
firebase init functions
```

4. Nainstalujte závislosti:
```bash
cd functions
npm install firebase-functions@latest firebase-admin axios
```

5. Zkopírujte kód z `gopay-backend.js` (Firebase Functions část) do `functions/index.js`

6. Nastavte konfiguraci:
```bash
firebase functions:config:set gopay.client_id="váš-client-id"
firebase functions:config:set gopay.client_secret="váš-client-secret"
firebase functions:config:set gopay.goid="váš-goid"
firebase functions:config:set gopay.sandbox="true"
```

7. Nasaďte Functions:
```bash
firebase deploy --only functions
```

### Krok 2: Frontend Konfigurace

1. **Upravte `packages.js`** - změňte URL backend endpointů:

```javascript
const gopayConfig = {
    sandbox: true, // false pro produkci
    backendUrl: 'https://váš-backend.com/api/gopay/create-payment',
    statusUrl: 'https://váš-backend.com/api/gopay/payment-status',
    returnUrl: 'https://bulldogo.cz/packages.html?payment=return',
    notificationUrl: 'https://váš-backend.com/api/gopay/notification',
    lang: 'CS'
};
```

2. **Ověřte, že je `gopay.js` načten v `packages.html`** (již je přidáno)

### Krok 3: Testování

1. **Testovací prostředí:**
   - Nastavte `sandbox: true` v konfiguraci
   - Použijte testovací údaje od GoPay
   - Testovací API: `https://gw.sandbox.gopay.com/api`

2. **Testovací karty:**
   - GoPay poskytuje testovací platební karty pro testování
   - Kontaktujte integrace@gopay.cz pro testovací údaje

3. **Otestujte flow:**
   - Vyberte balíček
   - Klikněte na "Zaplatit"
   - Měla by se otevřít GoPay platební brána
   - Dokončete testovací platbu
   - Ověřte, že se balíček aktivuje

## 🔐 Bezpečnost

### Důležité poznámky:

1. **Client Secret NIKDY neukládejte do frontend kódu!**
   - Pouze na backendu
   - Použijte proměnné prostředí nebo Firebase Functions config

2. **Ověřte autentizaci uživatele:**
   - Backend by měl ověřit Firebase ID token
   - Implementujte middleware pro ověření tokenu

3. **HTTPS je povinné:**
   - GoPay vyžaduje HTTPS pro produkci
   - Inline brána funguje pouze přes HTTPS

4. **Referer hlavička:**
   - GoPay kontroluje Referer hlavičku
   - Ujistěte se, že uživatel je přesměrován přímo z vaší domény

## 📊 Zpracování plateb

### Stavy plateb:

- **CREATED** - Platba vytvořena, čeká na dokončení
- **PAYMENT_METHOD_CHOSEN** - Platební metoda vybrána, čeká na výsledek
- **PAID** - Platba úspěšně uhrazena ✅
- **AUTHORIZED** - Platba autorizována (předautorizace)
- **CANCELED** - Platba zrušena
- **TIMEOUTED** - Platbě vypršela životnost

### Notifikace:

GoPay zasílá HTTP GET notifikace na `notification_url` při změně stavu platby.

Backend by měl:
1. Získat `id` z query parametru
2. Dotázat se na stav platby přes API
3. Aktualizovat stav v databázi
4. Pokud je platba PAID, aktivovat balíček uživatele

## 🐛 Řešení problémů

### Problém: "GoPay SDK není k dispozici"
- **Řešení:** Ověřte, že je GoPay JavaScript SDK správně načteno
- Zkontrolujte konzoli prohlížeče pro chyby

### Problém: "Nepodařilo se získat přístupový token"
- **Řešení:** Ověřte Client ID a Client Secret
- Zkontrolujte, že backend má správné proměnné prostředí

### Problém: "Chyba při vytváření platby"
- **Řešení:** 
  - Ověřte GoID
  - Zkontrolujte, že všechny povinné parametry jsou předány
  - Podívejte se na backend logy pro detailní chybu

### Problém: Inline brána se neotevře
- **Řešení:**
  - Ověřte, že používáte HTTPS
  - Zkontrolujte, že GoPay SDK je načteno
  - Otevřete konzoli prohlížeče pro chyby

## 📞 Podpora

- **GoPay technická podpora:** integrace@gopay.cz
- **Dokumentace:** https://doc.gopay.cz/
- **Testovací prostředí:** https://gw.sandbox.gopay.com/api

## 📝 Checklist před nasazením do produkce

- [ ] Nastavte `sandbox: false` v konfiguraci
- [ ] Použijte produkční GoPay údaje (Client ID, Secret, GoID)
- [ ] Změňte API URL na produkční: `https://gate.gopay.cz/api`
- [ ] Změňte JavaScript SDK URL na produkční: `https://gate.gopay.cz/gp-gw/js/embed.js`
- [ ] Ověřte, že všechny URL jsou HTTPS
- [ ] Otestujte celý flow v produkčním prostředí
- [ ] Nastavte monitoring pro notifikace
- [ ] Implementujte logování plateb pro audit
- [ ] Ověřte, že backend správně zpracovává všechny stavy plateb

## 🔄 Aktualizace

Při aktualizaci:
1. Zálohujte současnou konfiguraci
2. Aktualizujte kód
3. Otestujte v sandbox prostředí
4. Nasaďte do produkce

---

**Poznámka:** Tato integrace je základní implementace. Pro produkční použití doporučujeme:
- Přidat detailní error handling
- Implementovat retry logiku
- Přidat monitoring a alerting
- Implementovat audit log
- Přidat testy

