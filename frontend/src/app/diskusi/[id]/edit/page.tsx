"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import {
  api,
  ApiDiskusi,
  getAuthToken,
  getAuthUser,
  messageFromError,
} from "@/lib/api";
import DiskusiForm from "@/components/forum/DiskusiForm";

export default function EditDiskusiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const idDiskusiNum = parseInt(id, 10);

  const [diskusi, setDiskusi] = useState<ApiDiskusi | null>(null);
  const [sedangMemuat, setSedangMemuat] = useState(true);
  const [errorPesan, setErrorPesan] = useState<string | null>(null);

  useEffect(() => {
    let aktif = true;

    async function muatDanCekAkses() {
      const token = getAuthToken();
      if (!token) {
        router.replace(`/masuk?next=/diskusi/${id}/edit`);
        return;
      }

      if (Number.isNaN(idDiskusiNum)) {
        if (aktif) {
          setErrorPesan("ID diskusi tidak valid.");
          setSedangMemuat(false);
        }
        return;
      }

      try {
        const data = await api.getDiscussionDetail(idDiskusiNum);
        if (!aktif) return;

        const currentUser = getAuthUser();
        const bolehEdit =
          currentUser !== null &&
          (data.id_user === currentUser.id_user ||
            currentUser.role_user === "admin");

        if (!bolehEdit) {
          setErrorPesan(
            "Anda tidak memiliki izin untuk mengedit diskusi ini."
          );
        } else {
          setDiskusi(data);
        }
      } catch (err) {
        if (aktif) {
          setErrorPesan(
            messageFromError(err, "Diskusi tidak ditemukan atau gagal dimuat.")
          );
        }
      } finally {
        if (aktif) setSedangMemuat(false);
      }
    }

    muatDanCekAkses();
    return () => {
      aktif = false;
    };
  }, [id, idDiskusiNum, router]);

  if (sedangMemuat) {
    return (
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-24 w-full text-center space-y-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#007E7A] mx-auto" />
        <p className="text-xs text-slate-500 font-medium">
          Memuat data diskusi...
        </p>
      </div>
    );
  }

  if (errorPesan || !diskusi) {
    return (
      <div className="max-w-[640px] mx-auto px-4 sm:px-6 py-20 w-full">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-xs">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Tidak Dapat Membuka Halaman Edit
            </h2>
            <p className="text-xs text-slate-500">
              {errorPesan || "Diskusi tidak ditemukan."}
            </p>
          </div>
          <Link
            href={Number.isNaN(idDiskusiNum) ? "/diskusi" : `/diskusi/${idDiskusiNum}`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#007E7A] hover:bg-[#006965] text-white text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Diskusi</span>
          </Link>
        </div>
      </div>
    );
  }

  return <DiskusiForm mode="edit" initialData={diskusi} />;
}
