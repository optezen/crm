# Connect your business

Open **Builder → Connections** as a workspace owner or admin. Choose a service to see its setup steps. **All services** restores the full list. Use test contacts and sandbox credentials until you have verified the result in your workspace.

## Collect leads on your website

1. Choose **Website forms**, enter a recognizable name and create the connection. The one-time secret is only for server integrations. Keep it out of your website HTML.
2. Turn on **Hosted form**. Open the form in a new tab, enter a unique test email and submit once.
3. Find that email in Leads. Check the source and any campaign fields. If it is missing, check Recent errors and ask your administrator to verify Turnstile and the gateway.
4. Copy the link or paste the iframe into your website. Turning off the hosted form disables the link. For a custom server integration, see [website forms](WEBSITE_FORMS.md).

## Collect Facebook leads

Choose **Meta Lead Ads**, connect Facebook and grant access to your Pages. Select **Receive leads** on the intended Page. Submit a test lead from Meta and confirm it appears once in Leads. Check the selected Page and the integration worker if delivery stalls.

## Send WhatsApp messages

Review queued automations first. Connecting or replacing a sender may start sending queued messages immediately.

1. Choose **WhatsApp → Connect with Meta**. Have one Cloud API number and an approved template with one body variable (`{{1}}`) ready. Use a template without buttons or media.
2. Enter the exact approved name and language. Leave the country code blank for international numbers. Choose a six-digit registration PIN and keep it safe. Never enter an SMS code in the CRM.
3. Authorize the account that owns the number and template. This flow supports one account and one Cloud API number. Business app coexistence is disabled.
4. Check the sender in Connections. Use a consenting test contact to confirm the automation and delivery status. A verified number alone does not confirm delivery.

If setup stops, check the number registration and app subscription in Meta before retrying. Changes at Meta may have succeeded even if the CRM could not save them. A sender already selected in another workspace cannot be claimed here.

If **Connect with Meta** is unavailable, ask your operator to enable it or use the manual Meta Cloud API or Interakt fields. Interakt requires explicit confirmation and a test send to verify the key.

## Record Razorpay payments

Choose **Razorpay**, create a connection and register its webhook URL in test mode. Save the same webhook secret on both sides. Send a test payment with the issued invoice ID in the `invoice_id` note. Confirm a signed notification arrived before activating. Check the next test payment against its invoice.
