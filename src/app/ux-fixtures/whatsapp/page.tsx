import SignupWizard from '../../(app)/builder/connections/whatsapp/SignupWizard';

export default function Page() {
  return <main className="stack" style={{ maxWidth: 640, margin: 'auto' }}>
    <h1>WhatsApp signup fixture</h1>
    <p>Browser test only. Use sample values.</p>
    <SignupWizard appId="fixture" configId="fixture" version="v26.0" org="fixture" />
  </main>;
}
