import { LinkButton } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div className="max-w-sm">
        <p className="font-mono text-sm text-amber">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Esta página no existe</h1>
        <p className="mt-2 text-pencil">La ruta que buscas no está en DSCOPS.</p>
        <LinkButton href="/" variant="primary" className="mt-6">
          Volver al inicio
        </LinkButton>
      </div>
    </main>
  );
}
