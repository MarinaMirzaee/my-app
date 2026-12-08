"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../context/useAuth";
import AdminDashboard from "../../legacy-pages/AdminDashboard";

export default function Page() {
  const { user, status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/signin");
    if (status === "authenticated" && user?.role !== "admin") router.replace("/dashboard");
  }, [status, user, router]);
  if (status === "loading" || !user || user.role !== "admin") return null;
  return <AdminDashboard />;
}
