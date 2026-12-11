Once your terminal generates the QR code, link your WhatsApp account to the bot by scanning it from your primary phone's **Linked Devices** menu.

1. **Open Linked Devices in WhatsApp:** On your bot phone.
Open WhatsApp or WhatsApp Business on the primary phone number you want the bot to use. On **Android**, tap the three-dot menu (`⋮`) in the top-right corner and select **Linked devices**. On **iPhone**, go to **Settings** → **Linked Devices**.
*Verification:* You see the **Link a device** button and any currently linked sessions.


2. **Scan the terminal QR code:** Scan immediately before the code expires.
Tap **Link a device**, unlock your phone with your fingerprint, Face ID, or phone PIN if prompted, and point the camera at the QR code in your PowerShell window until it registers.
*Verification:* Your phone closes the scanner and displays a new linked session (such as Chrome or Windows), while your terminal stops printing new QR codes.


3. **Wait for the bot ready confirmation:** Takes 10–60 seconds.
Leave PowerShell open while `whatsapp-web.js` syncs the session and stores credentials in `.wwebjs_auth`.
*Verification:* Your terminal prints `Tech Core Hub WhatsApp bot is ready.`


4. **Send a test message:** Use a second WhatsApp number.
From a **different** phone or WhatsApp account, send `Hi` to the bot's number (sending from the bot's own phone is ignored because `api/bot.js` skips `msg.fromMe`).
*Verification:* The bot replies automatically with the Tech Core Hub welcome menu (`1 - Prices` through `5 - Talk to Human`).


Keep your primary phone active on WhatsApp at least once every 14 days so WhatsApp does not automatically log out the linked bot session.