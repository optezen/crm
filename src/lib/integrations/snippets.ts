// Ready-to-paste website code with the URL and API key already filled in. All of it runs on the
// website's server: the key must never reach browser JavaScript.
export type SnippetId = 'wordpress' | 'nextjs' | 'php' | 'curl';
export const SNIPPETS: { id: SnippetId; label: string; where: string }[] = [
  { id: 'wordpress', label: 'WordPress', where: 'Install the free “Code Snippets” plugin, add a new snippet, paste this and activate it. It covers every form made with Contact Form 7, WPForms, Elementor Pro or Gravity Forms, so you add it once.' },
  { id: 'nextjs', label: 'Next.js / Node', where: 'Call this from a route handler or server action when your form is submitted. Keep the key in an environment variable, never in browser code.' },
  { id: 'php', label: 'PHP', where: 'Paste this into the PHP file that receives your form.' },
  { id: 'curl', label: 'Any other', where: 'Any server that can send a web request works. This is the exact request.' },
];

const wordpress = (url: string, key: string) => `// Optezen: sends every website enquiry to your CRM leads.
if (!defined('OPTEZEN_URL')) define('OPTEZEN_URL', '${url}');
if (!defined('OPTEZEN_KEY')) define('OPTEZEN_KEY', '${key}');

function optezen_post($fields, $id) {
  $res = wp_remote_post(OPTEZEN_URL, [
    'timeout' => 8,
    'headers' => ['Authorization' => 'Bearer ' . OPTEZEN_KEY, 'Content-Type' => 'application/json', 'Idempotency-Key' => $id],
    'body' => wp_json_encode($fields),
  ]);
  $code = is_wp_error($res) ? 0 : (int) wp_remote_retrieve_response_code($res);
  if ($code === 0 || $code === 429 || $code >= 500) wp_schedule_single_event(time() + 300, 'optezen_retry', [$fields, $id]);
}
add_action('optezen_retry', 'optezen_post', 10, 2);

function optezen_lead($raw, $page = '') {
  $fields = [];
  foreach ($raw as $name => $value) {
    if (strpos((string) $name, '_') === 0) continue;
    $value = trim(is_array($value) ? implode(', ', array_filter($value, 'is_scalar')) : (string) $value);
    if ($value === '') continue;
    $fields[$name] = $value;
    if (empty($fields['email']) && is_email($value)) $fields['email'] = $value;
    if (empty($fields['phone']) && preg_match('/^\\+?[0-9 ()\\-]{8,18}$/', $value) && preg_match('/tel|phone|mobile|whatsapp|contact|number/i', $name)) $fields['phone'] = $value;
  }
  $fields['page_url'] = $page ?: (string) wp_get_referer();
  optezen_post($fields, 'wp-' . wp_generate_uuid4());
}

// Contact Form 7
add_action('wpcf7_mail_sent', function ($form) {
  $s = WPCF7_Submission::get_instance();
  if ($s) optezen_lead($s->get_posted_data(), $s->get_meta('url'));
});
// WPForms
add_action('wpforms_process_complete', function ($fields) {
  $out = [];
  foreach ($fields as $f) $out[sanitize_title($f['name'])] = $f['value'];
  optezen_lead($out);
}, 10, 1);
// Elementor Pro
add_action('elementor_pro/forms/new_record', function ($record) {
  $out = [];
  foreach ($record->get('fields') as $id => $f) $out[empty($f['title']) ? $id : sanitize_title($f['title'])] = $f['value'];
  optezen_lead($out);
}, 10, 1);
// Gravity Forms
add_action('gform_after_submission', function ($entry, $form) {
  $out = [];
  foreach ($form['fields'] as $f) $out[sanitize_title($f->label)] = $f->get_value_export($entry);
  optezen_lead($out, $entry['source_url']);
}, 10, 2);`;

const nextjs = (url: string, key: string) => `// Server only. In your .env file: OPTEZEN_KEY=${key}
export async function sendLead(form) {
  const res = await fetch("${url}", {
    method: "POST",
    headers: {
      "Authorization": \`Bearer \${process.env.OPTEZEN_KEY}\`,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({ name: form.name, phone: form.phone, email: form.email, message: form.message }),
  });
  if (!res.ok) console.error("Optezen lead failed", res.status);
}`;

const php = (url: string, key: string) => `<?php
$ch = curl_init('${url}');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_TIMEOUT => 8,
  CURLOPT_HTTPHEADER => ['Authorization: Bearer ${key}', 'Content-Type: application/json', 'Idempotency-Key: ' . bin2hex(random_bytes(16))],
  CURLOPT_POSTFIELDS => json_encode([
    'name' => $_POST['name'] ?? '', 'phone' => $_POST['phone'] ?? '',
    'email' => $_POST['email'] ?? '', 'message' => $_POST['message'] ?? '',
  ]),
]);
curl_exec($ch);
if (curl_getinfo($ch, CURLINFO_RESPONSE_CODE) >= 300) error_log('Optezen lead failed');`;

const curl = (url: string, key: string) => `curl -X POST "${url}" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: a-new-id-for-every-enquiry" \\
  -d '{"name":"Asha Rao","phone":"+919845012345","email":"asha@example.com","message":"I want to know more"}'`;

export const snippet = (id: SnippetId, url: string, key: string) => ({ wordpress, nextjs, php, curl })[id](url, key);

/** One message the client can forward to whoever runs their website. */
export const developerBrief = (url: string, key: string) => `Please connect our website enquiry forms to our CRM (Optezen).

Send every form submission from the website's SERVER (not from browser JavaScript) as a POST request:

URL: ${url}
API key: ${key}
Header: Authorization: Bearer ${key}
Body (JSON): name, phone, email, message. Phone or email is required. Extra fields are kept with the lead.

The same key works for every form on the website. Keep it private.
Replies: 201 = lead created, 200 = already received, 422 = no phone or email, 401 = wrong key.

--- WordPress (Contact Form 7, WPForms, Elementor Pro, Gravity Forms): paste once ---

${wordpress(url, key)}

--- Any other server ---

${curl(url, key)}
`;
