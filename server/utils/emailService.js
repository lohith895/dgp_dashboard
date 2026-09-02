/**
 * emailService.js
 * Utility to send emails via SMTP / Nodemailer
 */

const nodemailer = require("nodemailer");

let transporter = null;

function getTransporter() {
    if (transporter) return transporter;

    const host = process.env.SMTP_HOST || "smtp.gmail.com";
    const port = parseInt(process.env.SMTP_PORT || "587");
    const user = process.env.SMTP_USER || "";
    const pass = process.env.SMTP_PASS || "";

    if (user && pass) {
        transporter = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            auth: { user, pass }
        });
    } else {
        // Console / Json Fallback mode when SMTP credentials are not yet added to .env
        transporter = nodemailer.createTransport({
            jsonTransport: true
        });
    }

    return transporter;
}

async function sendPasswordResetEmail(toEmail, resetToken, userName) {
    try {
        const transport = getTransporter();
        const resetUrl = `http://localhost:3000/?resetToken=${resetToken}`;
        const fromEmail = process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@police.gov.in";

        const mailOptions = {
            from: `"APP Finance Dashboard" <${fromEmail}>`,
            to: toEmail,
            subject: "🔐 Password Reset Instructions — APP Finance Dashboard",
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; background: #ffffff;">
                    <h2 style="color: #111827; margin-top: 0;">APP Finance Dashboard</h2>
                    <p style="color: #374151; font-size: 15px;">Hello <strong>${userName}</strong>,</p>
                    <p style="color: #4b5563; font-size: 14px; line-height: 1.5;">
                        We received a request to reset your password for your <strong>APP Finance Dashboard</strong> account.
                    </p>
                    <div style="text-align: center; margin: 24px 0;">
                        <a href="${resetUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
                            Reset Password Now
                        </a>
                    </div>
                    <p style="color: #6b7280; font-size: 13px; line-height: 1.4;">
                        If the button above does not work, copy and paste this link into your browser:<br/>
                        <a href="${resetUrl}" style="color: #2563eb; word-break: break-all;">${resetUrl}</a>
                    </p>
                    <p style="color: #9ca3af; font-size: 12px; margin-top: 20px; border-top: 1px solid #f3f4f6; padding-top: 12px;">
                        This password reset link will expire in 1 hour. If you did not request this reset, please ignore this email.
                    </p>
                </div>
            `
        };

        const info = await transport.sendMail(mailOptions);
        console.log(`✉️ Password reset email sent to ${toEmail}:`, info.messageId || info.response);
        return { success: true, messageId: info.messageId };

    } catch (err) {
        console.error("✗ Failed to send email:", err.message);
        return { success: false, error: err.message };
    }
}

module.exports = {
    sendPasswordResetEmail
};
