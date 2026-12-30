# Wallet integration

Loopwise talks to Apple and Google directly. No PassKit-style reseller is involved and there is no fee per card.

**Status.** The code is complete and tested as far as it can be without accounts. Apple passes are signed with a test certificate and checked with OpenSSL, and push is tested against a local HTTP/2 server. Google calls are tested against simulated responses. **No card has yet been added to a real iPhone or Android phone.** Until credentials are set, customers use the web card and no wallet button appears.

## Apple Wallet

1. Join the Apple Developer Program (paid yearly).
2. Under Identifiers, create a **Pass Type ID**, such as `pass.com.yourcompany.loyalty`.
3. Create the key and signing request, upload `pass.csr`, and download `pass.cer`:
   ```bash
   openssl req -new -newkey rsa:2048 -nodes -keyout pass.key -out pass.csr -subj "/CN=Loopwise Pass"
   openssl x509 -inform der -in pass.cer -out pass.pem
   ```
4. Download the **Worldwide Developer Relations** intermediate that issued your certificate (named in its Issuer field, usually G4) and convert it the same way to `wwdr.pem`.
5. Encode each file with `base64 -w0 <file>` (on a Mac: `base64 -i <file>`) and set the `APPLE_*` variables.
6. In `/admin/operations`, choose **Check now**. It verifies that key, certificate, issuer, identifiers and dates match.

Keep `pass.key` out of the repository. The certificate expires after about a year. Renew it before then with the same Pass Type ID: existing cards keep working, but cannot update while it is expired.

How it works: the card registers itself with `/api/wallet/apple/v1`. After a stamp, a job sends an empty push, and the phone fetches the new pass. Updates need an `https` `APP_URL`.

## Google Wallet

1. In the Google Pay and Wallet Console, request access to the Google Wallet API and note the **Issuer ID**.
2. In Google Cloud, enable the **Google Wallet API**, create a service account and download its JSON key.
3. In the Wallet Console, add the service account's email as a user with developer access.
4. Encode the JSON with `base64 -w0`, set both `GOOGLE_*` variables, and choose **Check now**.
5. New issuers start in demo mode, where only test accounts can save cards. Request publishing access to go live.

Each program is a loyalty class and each customer's card is an object. Google downloads the logo and stamp picture from signed Loopwise addresses, so `APP_URL` must be reachable from the internet.

## Before announcing wallet support

- [ ] Add a card on a real iPhone and a real Android phone.
- [ ] Stamp it, and see it update without opening the web card.
- [ ] Earn and redeem a reward, then archive a test program and see the card expire.
- [ ] Send a wallet campaign to yourself. Google limits notifications per card per day.
- [ ] Replace the two buttons in `src/app/card/[token]/page.tsx` with the official Apple and Google badge artwork. Both companies require it, and their files may not be redistributed here.
