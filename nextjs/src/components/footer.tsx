import { cn } from "~/lib/utils";

export default function Footer({ className }: { className?: string }) {
  return (
    <footer className={cn("", className)}>
      <div className="container mx-auto px-4 py-6">
        <p className="text-center text-sm text-muted-foreground">
          AI texts can be wrong. Read your README before you publish it.
        </p>
      </div>
    </footer>
  );
}
