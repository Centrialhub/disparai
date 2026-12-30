import { ProductLoading } from "./components/ProductLoading";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./index.css";
import "./styles/brand.css";
import App from "./App";
import { initializeSupabase } from "./lib/supabase";

const root = ReactDOM.createRoot(document.getElementById("root")!);
root.render(<ProductLoading />);
void initializeSupabase()
  .then(() =>
    root.render(
      <React.StrictMode>
        <BrowserRouter>
          <App />
          <Toaster richColors position="bottom-right" />
        </BrowserRouter>
      </React.StrictMode>,
    ),
  )
  .catch(() =>
    root.render(
      <main className="auth-page">
        <section className="auth-form" role="alert">
          <h1>Não foi possível conectar</h1>
          <p>Confira sua conexão e tente novamente para acessar sua conta.</p>
          <button
            className="text-link"
            onClick={() => window.location.reload()}
          >
            Tentar novamente
          </button>
        </section>
      </main>,
    ),
  );
