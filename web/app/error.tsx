"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <h1 className="font-heading text-4xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-4 font-heading text-lg">The brief service could not be reached.</p>
      <Button onClick={retry} variant="outline" className="mt-6">
        Try again
      </Button>
    </>
  );
}
