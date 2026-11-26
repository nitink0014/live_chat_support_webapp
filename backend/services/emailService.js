
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export const sendInvitationEmail = async ({
  email,
  invitationUrl,
  organizationName,
  propertyName,
  role,
}) => {
  const mailOptions = {
    from: {
      name: process.env.EMAIL_FROM_NAME || 'Chat Support',
      address: process.env.EMAIL_FROM,
    },
    to: email,
    subject: `You're invited to join ${organizationName}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px;">
        <h2>You're invited to join Chat Support!</h2>

        <p>You have been invited to join <strong>${organizationName}</strong>.</p>

        <p><strong>Website:</strong> ${propertyName}</p>
        <p><strong>Role:</strong> ${role}</p>

        <p>Click the button below to accept your invitation:</p>

        <a href="${invitationUrl}"
           style="display: inline-block; background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">
          Accept Invitation
        </a>

        <p>This invitation expires in 7 days.</p>

        <p>If you weren't expecting this invitation, you can ignore this email.</p>
      </div>
    `,
  };

  return transporter.sendMail(mailOptions);
};

export const verifyEmailConnection = async () => {
  return transporter.verify();
};
