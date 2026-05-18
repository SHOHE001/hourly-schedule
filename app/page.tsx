import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { Button } from "@/components/ui/button";

export default async function Home() {
  const session = await auth();
  if (session?.user && !session.error) {
    redirect("/day");
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="max-w-md w-full text-center space-y-6">
        <h1 className="text-3xl font-semibold tracking-tight">schedule</h1>
        <p className="text-muted-foreground text-sm">
          Google Calendar と直接連携する個人用日ビュー。サインインして開始してください。
        </p>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/day" });
          }}
        >
          <Button type="submit" size="lg" className="w-full">
            Google でサインイン
          </Button>
        </form>
        {session?.error === "RefreshAccessTokenError" && (
          <p className="text-sm text-destructive">
            セッションが切れました。もう一度サインインしてください。
          </p>
        )}
      </div>
    </main>
  );
}
