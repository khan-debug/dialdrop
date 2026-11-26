# DialDrop

Send phone numbers from your laptop to your phone, then tap to call.

## Use
1. Open the site on the laptop, choose **Laptop**.
2. Scan the QR with the phone (or choose **Phone** and type the code).
3. Add numbers on the laptop. Tap one on the phone.

## Run locally (same Wi-Fi)
    npm install
    npm run dev
Open `http://<laptop-LAN-IP>:8787` on **both** devices, so the QR points to the right address.
Allow port 8787 in the laptop firewall if the phone cannot connect.

## Deploy (Cloudflare Workers)
    npx wrangler login
    npm run deploy
Or in the Cloudflare dashboard, create a Worker from your GitHub repo (deploy command: `npx wrangler deploy`).

GitHub Pages will not work: it cannot run the sync server.

## Notes
- Each pairing code is a separate room. Anyone with the code can see and edit that list, so keep it private.
- Works on any network once deployed, not only the same Wi-Fi.
- A list is deleted 24 hours after its last change.
- `tel:` opens the default dialer. Whether an app chooser appears is decided by the phone.
- No login or rate limiting.

## Credits
`public/qrcode.js`: qrcode-generator by Kazuhiko Arase (MIT).
