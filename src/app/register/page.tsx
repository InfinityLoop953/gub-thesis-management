import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { LOGIN_PATH } from "@/config/auth";

export const metadata: Metadata = { title: "Student registration" };

export default function RegistrationPage() {
  return (
    <main className="flex flex-1 flex-col bg-background">
      <header className="bg-brand px-5 py-5 text-white sm:px-8">
        <p className="mx-auto max-w-5xl font-semibold">GUB Thesis Management</p>
      </header>
      <section className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-lg border border-border bg-white p-5 sm:p-8">
          <h1 className="text-2xl font-semibold sm:text-3xl">Student registration</h1>
          <p className="mt-2 mb-6 text-sm text-muted">
            An Administrator must verify your account before you can sign in.
          </p>
          <RegisterForm />
          <p className="mt-6 text-sm text-muted">
            Already registered?{" "}
            <Link href={LOGIN_PATH} className="font-medium text-brand underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
