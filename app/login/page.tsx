export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto grid min-h-screen max-w-sm content-center gap-4 px-6">
      <h1 className="text-4xl">Street Match CRM</h1>
      <form method="post" action="/api/login" className="grid gap-3">
        <label htmlFor="password" className="text-sm font-medium">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
        {error ? <p role="alert" className="text-bad">{error === "locked" ? "Too many attempts. Try again in 15 minutes." : "That password didn&apos;t work."}</p> : null}
        <button className="btn btn-pri">Sign in</button>
      </form>
    </main>
  );
}
