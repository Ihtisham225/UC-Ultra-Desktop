import { LegalLayout } from "@/components/LegalLayout";

export default function Privacy() {
  return (
    <LegalLayout
      title="Privacy Notice"
      description="How Tech Town Swat collects, uses, and protects your personal data on UCU."
      path="/privacy"
      updated="January 2027"
    >
      <p>
        This Privacy Notice explains how <strong>Tech Town Swat</strong> ("we", "us") collects, uses,
        and shares personal data when you use UC Ultra (the "Service"): the website at ucultra.com,
        the desktop app for Windows and Mac, and the phone app for iPhone and Android. We act as the data controller for
        your account and for how you use the Service. The records a business keeps in it about its own customers,
        patients, suppliers and staff belong to that business: it decides what to record and why, and we hold them on its behalf.
      </p>

      <h2>1. Data we collect</h2>
      <ul>
        <li><strong>Account data:</strong> name, email, username, password (hashed).</li>
        <li><strong>Shop and business data:</strong> shop name, products, inventory, sales, customers, staff records you create.</li>
        <li><strong>Patient records:</strong> if your business is a hospital, clinic, pharmacy or lab, the patient details, visits, prescriptions, test results and photos you enter.</li>
        <li><strong>Identity documents:</strong> CNIC numbers or photos, only if you choose to record them, for example for someone you buy a used phone from.</li>
        <li><strong>Support data:</strong> messages and attachments you send us.</li>
        <li><strong>Usage and device data:</strong> IP address, browser type, device identifiers, log/telemetry data.</li>
        <li><strong>Cookies:</strong> essential cookies for authentication and preferences.</li>
        <li><strong>Google sign-in:</strong> if you choose "Continue with Google", we receive your Google account&apos;s name, email address and account ID. We don&apos;t receive your Google password or anything else from your Google account.</li>
        <li><strong>Sign in with Apple:</strong> if you use it in the iPhone app, we receive your Apple account ID and the email address you choose to share.</li>
      </ul>

      <h3>The phone app</h3>
      <ul>
        <li><strong>Device and notifications:</strong> the phone&apos;s name and model, the app version, and a push notification token, so we can send the alerts you switch on and let you sign a phone out from Settings.</li>
        <li><strong>Camera:</strong> used only while you scan a barcode or take a photo to add to a record, such as a product, a bill, a document or a patient. Barcode images are not stored; a photo is uploaded only when you add it.</li>
        <li><strong>Photos:</strong> used only when you pick a photo or file to add. We don't read your other photos.</li>
        <li><strong>Your own ledgers:</strong> if you keep a ledger with someone in the app, we store their name, the phone number or email you write for them, and the amounts, dates and notes. Unless you turn that off, we tell that person you added a ledger with them: in the app, or by email if they don&apos;t use it. That message has your name and never the amounts. Nobody else sees the ledger until they say it is them. Then you both see the same entries. Anyone can stop these emails with the link inside them.</li>
        <li><strong>Bluetooth:</strong> used only to find and print on your receipt printer. It is not used for location.</li>
        <li>The app does not track you across other apps or websites, shows no ads, and has no analytics or advertising SDKs.</li>
      </ul>

      <h2>2. How we use your data</h2>
      <ul>
        <li>Create and manage your account (contract performance).</li>
        <li>Provide, maintain, and improve the Service (legitimate interests, contract performance).</li>
        <li>Receive subscription payments by Raast transfer (contract performance, legal obligation).</li>
        <li>Provide customer support (contract performance, legitimate interests).</li>
        <li>Prevent fraud and abuse and maintain security (legitimate interests, legal obligation).</li>
        <li>Comply with legal obligations.</li>
      </ul>

      <h2>3. Who we share data with</h2>
      <ul>
        <li><strong>Service providers / subprocessors</strong> — hosting, database, analytics, email and support tooling, strictly to operate the Service.</li>
        <li><strong>Vercel and Neon</strong> — host the website, uploaded files and the database, on servers outside Pakistan, including in the United States. Vercel also counts visits and page speed on our website, without cookies.</li>
        <li><strong>WhatsApp (Meta)</strong> — when a receipt or a payment reminder is sent by WhatsApp: the phone number and what the message says.</li>
        <li><strong>Google Fonts and YouTube</strong> — your browser loads our website&apos;s lettering from Google, and a video from YouTube when one of our announcements has one. They see your IP address when it does.</li>
        <li><strong>Raast</strong> — used by you to send subscription payments to our Raast ID 03480152906.</li>
        <li><strong>Apple and Google</strong> — deliver the phone app&apos;s notifications (through Expo&apos;s push service) and, if you use them, Google sign-in and Sign in with Apple.</li>
        <li><strong>Zapzetta</strong> — only if you open an online store: the products you mark Show online, your store&apos;s name, logo and contact details, and the orders placed there.</li>
        <li><strong>Professional advisers</strong> — legal, accounting, and similar advisers under duties of confidentiality.</li>
        <li><strong>Authorities</strong> — when required by law or to protect rights, safety, and property.</li>
      </ul>
      <p>We do not sell your personal data.</p>

      <h2>4. International transfers</h2>
      <p>
        Your data may be processed in countries outside your own, including by our subprocessors and
        Raast transfers within Pakistan. Where required we rely on appropriate safeguards such as Standard Contractual Clauses.
      </p>

      <h2>5. Data retention</h2>
      <p>
        We keep personal data for as long as your account is active and for a reasonable period
        afterwards to comply with legal, accounting, or reporting requirements. When no longer needed
        we delete or anonymise it.
      </p>

      <h2>6. Your rights</h2>
      <p>Depending on your jurisdiction you may have the right to:</p>
      <ul>
        <li>Access the personal data we hold about you;</li>
        <li>Request correction or deletion;</li>
        <li>Restrict or object to certain processing;</li>
        <li>Request portability of your data;</li>
        <li>Withdraw consent where processing is based on consent;</li>
        <li>Lodge a complaint with your local data protection authority.</li>
      </ul>
      <p>To exercise these rights, contact us via the <a href="/support">Support</a> page.</p>

      <h3>Deleting your account</h3>
      <p>
        You can delete your account yourself at any time, from <a href="/delete-account">ucultra.com/delete-account</a>,
        from Settings → Security on the website, or in the phone app under More → Delete account. It deletes your
        account and every store you are the only owner of, immediately. See that page for exactly what is
        deleted and what we must keep.
      </p>

      <h2>7. Security</h2>
      <p>
        We implement appropriate technical and organisational measures, including encryption in
        transit, passwords stored only in hashed form, and access controls that keep each store&apos;s records separate, to protect your data. No system is
        completely secure and we cannot guarantee absolute security.
      </p>

      <h2>8. Cookies</h2>
      <p>
        We use essential cookies to keep you signed in and to remember preferences (such as language
        and theme). You can manage cookies through your browser settings; disabling essential cookies
        may impair the Service.
      </p>

      <h2>9. Children</h2>
      <p>
        The Service is not directed to children under 13 (or the equivalent minimum age in your
        jurisdiction). We do not knowingly collect personal data from children.
      </p>

      <h2>10. Changes</h2>
      <p>
        We may update this Notice from time to time. Material changes will be communicated through
        the Service or by email.
      </p>

      <h2>11. Contact</h2>
      <p>
        Tech Town Swat — contact us via the <a href="/support">Support</a> page for any privacy
        questions or requests.
      </p>
    </LegalLayout>
  );
}
