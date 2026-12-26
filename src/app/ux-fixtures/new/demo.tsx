'use client';
import { WebsiteKey } from '../../../components/studio/ConnectWebsite';
export const WebsiteDemo = () => <div className="web-site"><WebsiteKey url="https://crm.example.test/api/webhooks/forms/sample" apiKey="sample-key-for-the-fixture-page" onTest={async () => ({ ok: true, message: 'It works.' }) as never} onNewKey={() => {}} /></div>;
