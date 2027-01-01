import { Component, type ReactNode } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Keeps a page that breaks from blanking the whole window: it shows this in the
 * page's place. Reloading keeps everything saved on this computer, including
 * bills still waiting to upload.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground">
        <div className="max-w-md w-full text-center space-y-4">
          <TriangleAlert className="size-12 mx-auto text-destructive" aria-hidden />
          <h1 className="text-2xl font-bold">This page didn't load</h1>
          <p className="text-muted-foreground">
            Something went wrong on this page. Anything already saved is safe. If you were saving
            something, check whether it went through before doing it again.
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
            <Button onClick={() => window.location.reload()}><RefreshCw /> Reload</Button>
            <Button variant="outline" onClick={() => { window.location.hash = "#/"; window.location.reload(); }}>Go to the start</Button>
          </div>
        </div>
      </div>
    );
  }
}
