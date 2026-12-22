# Email accounts

Use /signup to register and /login to sign in. Confirmed users without a workspace reach the business prompt through /work. A team invitation keeps its original destination through signup, sign-in and recovery. Signing in by email link does not register new users.

## Deployment checks

- Set NEXT_PUBLIC_SITE_URL to the canonical HTTPS origin of the web app. Set the Supabase Auth site URL for that project and allow the exact callback path /auth/callback on the trusted app origin, including its next and flow query parameters. Keep the default Supabase confirmation links that use {{ .ConfirmationURL }}.
- Enable email signup and confirmation. Configure a verified custom SMTP sender for customers outside the Supabase project team. Check delivery, spam placement and rate limits before launch.
- While Vercel protection is enabled, testers need access to the deployment. Use the same browser profile to request and open links. The server saves a verification cookie in that browser. A newer request can replace the previous verifier.
- Test registration with an unused inbox. Confirm the email, describe the business and check the generated dashboard. Sign out, then sign in with the password. Test an email sign-in link separately.
- Visit /login?mode=forgot and request a password reset. Follow the latest email to /auth/reset, choose a new password, then sign out and confirm the new password works. Never share the reset URL, code or password.
- A missing or expired link should return to account access with a recovery option. Never log callback query strings or email tokens.
