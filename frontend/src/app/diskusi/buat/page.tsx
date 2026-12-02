"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getAuthToken } from "@/lib/api";
import DiskusiForm from "@/components/forum/DiskusiForm";

export default function BuatDiskusiBaruPage() {
  const router = useRouter();
  const [siapMembuat, setSiapMembuat] = useState(false);

  useEffect(() => {
    if (getAuthToken()) {
      setSiapMembuat(true);
      return;
    }
    router.replace("/masuk?next=/diskusi/buat");
  }, [router]);

  if (!siapMembuat) {
    return (
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-24 w-full text-center space-y-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#007E7A] mx-auto" />
        <p className="text-xs text-slate-500 font-medium">
          Mengalihkan ke halaman masuk...
        </p>
      </div>
    );
  }

  return <DiskusiForm mode="create" />;
}
