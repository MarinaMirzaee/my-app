"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import DashboardLayout from "../../layouts/DashboardLayout";
import { useAuth } from "../../context/useAuth";
export default function Layout({ children }) {
  const { user, status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/signin");
  }, [status, router]);
  if (status === "loading" || !user) return null;
  return <DashboardLayout>{children}</DashboardLayout>;
}
