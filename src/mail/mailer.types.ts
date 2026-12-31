/** The variables each email template needs, by template name. */
export type EmailTemplates = {
    /** To an address someone started a Registration with: a link to verify it, valid for `validHours`. */
    'registration-verification': { link: string; validHours: number };
    'registration-user-exists': { loginLink: string };
    /** To the new address of a User changing their email: a link to verify it, valid for `validHours`. */
    'email-change-verification': { username: string; link: string; validHours: number };
    /** To the current address of a User changing their email: which address the change was asked for, and how to stop it. */
    'email-change-requested': { username: string; newEmail: string };
    /** To each Active Admin: a new User is Pending and waits for Approval. */
    'user-pending': { username: string; email: string; usersLink: string };
    /** To the person: an Admin approved them. */
    'user-approved': { username: string; loginLink: string };
    /** To the person: an Admin rejected them, and the User is deleted. */
    'user-rejected': { username: string };
    /** To a User: a link to set a new password, valid for `validHours`. */
    'password-reset': { username: string; link: string; validHours: number };
    /** To the person: an Admin created a User for them, with a link to set their first password, valid for `validHours`. */
    'user-created': { username: string; link: string; validHours: number };
    /** To a User: the New recipes notification, the Recipes other Users added in the past day, each with a link to it. */
    'new-recipes': { recipes: { name: string; link: string }[] };
};

/** One email for one recipient, rendered from a template. */
export type Email = {
    [T in keyof EmailTemplates]: { to: string; template: T; variables: EmailTemplates[T] };
}[keyof EmailTemplates];

/** The only way services send email. Production sends over SMTP; tests keep the emails in memory. */
export interface Mailer {
    send(email: Email): Promise<void>;
}

/** What a service that emails links needs: the mailer, and the public base URL for the links, without a trailing slash. */
export type MailDeps = { mailer: Mailer; appUrl: string };
