import { redirect } from "next/navigation";

import { loginAction, registerAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/auth";

import styles from "./styles.module.css";

type AuthPageProps = {
  searchParams?: Promise<{
    tab?: string;
    error?: string;
  }>;
};

const errorMap: Record<string, string> = {
  usuario_o_password_invalido:
    "El usuario debe tener al menos 3 caracteres y la contraseña 6.",
  passwords_no_coinciden: "Las contraseñas no coinciden.",
  usuario_ya_existe: "Ese usuario ya está registrado.",
  credenciales_invalidas: "Usuario o contraseña incorrectos.",
};

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  const params = (await searchParams) ?? {};
  const tab = params.tab === "register" ? "register" : "login";
  const errorText = params.error ? errorMap[params.error] : null;

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <div className={styles.header}>
          <p className={styles.kicker}>Gastos Domésticos</p>
          <h1>Gestiona tu economía sin complicaciones</h1>
          <p className={styles.description}>
            Registra ingresos y gastos, organiza tus categorías y revisa tu
            evolución por fechas.
          </p>
        </div>

        {errorText ? <p className={styles.error}>{errorText}</p> : null}

        <div className={styles.tabs}>
          <a
            className={tab === "login" ? styles.tabActive : styles.tab}
            href="/auth?tab=login"
          >
            Iniciar sesión
          </a>
          <a
            className={tab === "register" ? styles.tabActive : styles.tab}
            href="/auth?tab=register"
          >
            Crear cuenta
          </a>
        </div>

        {tab === "login" ? (
          <form action={loginAction} className={styles.form}>
            <label>
              Usuario
              <input name="username" required minLength={3} />
            </label>
            <label>
              Contraseña
              <input name="password" type="password" required minLength={6} />
            </label>
            <button type="submit">Entrar</button>
          </form>
        ) : (
          <form action={registerAction} className={styles.form}>
            <label>
              Usuario
              <input name="username" required minLength={3} />
            </label>
            <label>
              Contraseña
              <input name="password" type="password" required minLength={6} />
            </label>
            <label>
              Repite la contraseña
              <input
                name="passwordConfirm"
                type="password"
                required
                minLength={6}
              />
            </label>
            <button type="submit">Crear cuenta</button>
          </form>
        )}
      </section>
    </main>
  );
}
