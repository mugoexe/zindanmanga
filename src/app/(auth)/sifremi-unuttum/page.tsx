import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import tr from "@/messages/tr.json";

export const metadata: Metadata = { title: tr.auth.forgotPage.title };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
