# Email setup (confirmation and password reset)

**Status: prepared, not operational.** Real email delivery has **not** been tested, because it needs an account with an email provider. Email confirmation is, and must stay, **ON**.

## Why this is needed
Supabase's built-in email service is for testing only. As of this writing: it delivers **only to addresses that belong to your Supabase organization team**, is limited to about **2 emails per hour**, and has no delivery guarantee. Parents and teachers would not receive confirmation or reset emails. (Source: Supabase docs, "Auth SMTP".) Check the current limits on that page before launch, as Supabase can change them.

## One-time setup (about 20 minutes, you do this in two dashboards)
1. Choose a transactional email provider with a free tier (for example Resend, Brevo, Postmark, Amazon SES). You need a sending address on a domain you own (for example `no-reply@your-academy.org`), and you must verify the domain with the provider (it gives you DNS records to add).
2. From the provider, copy: SMTP **host, port, username, password**. Keep them private. **Do not paste them in chat.**
3. Supabase → Authentication → **SMTP Settings** → enable custom SMTP → enter sender name ("رحلتي مع القرآن"), sender address and the four values → Save. After saving, the hourly limit is 30 emails and can be raised on the Rate Limits page.
4. Supabase → Authentication → **URL Configuration**: set Site URL and add `/reset-password` to Redirect URLs (see `DEPLOYMENT.md`).
5. Supabase → Authentication → **Email Templates** (editable once custom SMTP is on): suggested subjects and text below.

## Templates (ready-made files)
Ready-to-paste Arabic HTML templates are in `supabase/email-templates/` (`confirm-signup.html`, `reset-password.html`). Open each file, copy everything below the first comment line, and paste it into the matching template in Supabase; set the subject given in the comment. Do not remove `{{ .ConfirmationURL }}`.

## Suggested wording (plain text version)
**Confirm sign-up** — Subject: `أكّد بريدك الإلكتروني — رحلتي مع القرآن`
> السلام عليكم، مرحبًا بك في رحلتي مع القرآن. اضغط الرابط التالي لتأكيد بريدك الإلكتروني: {{ .ConfirmationURL }}
> بعد التأكيد ستنتظر موافقة إدارة الأكاديمية على حسابك.

**Reset password** — Subject: `إعادة تعيين كلمة المرور — رحلتي مع القرآن`
> السلام عليكم، طلبتَ إعادة تعيين كلمة المرور. اضغط الرابط التالي لاختيار كلمة مرور جديدة: {{ .ConfirmationURL }}
> إن لم تطلب ذلك فتجاهل هذه الرسالة؛ لن يتغير شيء.

## How to test it (do this once, then tick it in `RELEASE-CHECKLIST.md`)
1. Sign up on the live site with a real address you control (use the academy join code). Expect a confirmation email. Click it.
2. Sign in → the screen says the account awaits approval. Approve it in Admin → Users.
3. Sign out → *Forgot your password?* → expect the reset email → open the link → it must land on `/reset-password` → set a new password → sign in.

## Notifications
The product sends no marketing or digest emails. The only emails are the two above, so there is no notification spam to manage.
