import Link from "next/link";
import { NccLogo } from "@/components/ui/ncc-logo";

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto">
            <NccLogo size={48} />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-[#1B2A4A]">
            NCC Clearinghouse
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Account creation is managed by your administrator.
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Contact your team lead to get access.
          </p>
        </div>

        <div className="text-center">
          <Link
            href="/login"
            className="text-sm font-medium text-[#1B2A4A] hover:text-[#C9A84C]"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
