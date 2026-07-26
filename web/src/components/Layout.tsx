import { Outlet } from "react-router-dom";
import { useSelector } from "react-redux";
import type { RootState } from "@/store";
import { Navbar } from "./Navbar";

export function Layout() {
  const isAuthenticated = useSelector(
    (state: RootState) => state.auth.isAuthenticated,
  );

  return (
    <>
      {isAuthenticated && <Navbar />}

      <main className={isAuthenticated ? "pt-20 min-h-screen bg-background" : "min-h-screen bg-background"}>
        <Outlet />
      </main>
    </>
  );
}
