/** Plain data so Settings and tests can use it without loading the mail client. */
/** Server settings for mailboxes that offer app passwords (each provider's published IMAP settings). */
export const MAIL_PRESETS: Record<string, { label: string; host: string; port: number; security: 'tls' | 'starttls'; guide: string }> = {
  gmail: { label: 'Gmail', host: 'imap.gmail.com', port: 993, security: 'tls', guide: 'https://support.google.com/accounts/answer/185833' },
  icloud: { label: 'iCloud Mail', host: 'imap.mail.me.com', port: 993, security: 'tls', guide: 'https://support.apple.com/en-us/102654' },
  yahoo: { label: 'Yahoo Mail', host: 'imap.mail.yahoo.com', port: 993, security: 'tls', guide: 'https://help.yahoo.com/kb/SLN15241.html' },
  fastmail: { label: 'Fastmail', host: 'imap.fastmail.com', port: 993, security: 'tls', guide: 'https://www.fastmail.help/hc/en-us/articles/360058752854' },
  aol: { label: 'AOL Mail', host: 'imap.aol.com', port: 993, security: 'tls', guide: 'https://help.aol.com/articles/Create-and-manage-app-password' },
  zoho: { label: 'Zoho Mail', host: 'imap.zoho.com', port: 993, security: 'tls', guide: 'https://www.zoho.com/mail/help/adminconsole/two-factor-authentication.html#alink5' },
  gmx: { label: 'GMX Mail', host: 'imap.gmx.com', port: 993, security: 'tls', guide: 'https://support.gmx.com/pop-imap/toggle.html' },
  proton: { label: 'Proton Mail (Bridge)', host: '127.0.0.1', port: 1143, security: 'starttls', guide: 'https://proton.me/support/protonmail-bridge-install' },
  other: { label: 'Other mail server (IMAP)', host: '', port: 993, security: 'tls', guide: '' },
};
