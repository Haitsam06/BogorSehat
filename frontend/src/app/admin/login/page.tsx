"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Shield,
  Mail,
  Lock,
  XCircle,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { FormInput, FormPassword, FormAlert } from "@/components/ui";
import { api, messageFromError } from "@/lib/api";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email_petugas, set_email_petugas] = useState("");
  const [kata_sandi_petugas, set_kata_sandi_petugas] = useState("");
  const [sedang_memuat, set_sedang_memuat] = useState(false);
  const [pesan_error, set_pesan_error] = useState<string | null>(null);

  const tangani_submit_login = async (e: React.FormEvent) => {
    e.preventDefault();
    set_pesan_error(null);

    if (!email_petugas || !kata_sandi_petugas) {
      set_pesan_error("Silakan masukkan email dan kata sandi.");
      return;
    }

    set_sedang_memuat(true);
    try {
      const res = await api.login(email_petugas.trim(), kata_sandi_petugas);
      if (res.data.role_user !== "admin") {
        set_pesan_error("Akun Anda tidak memiliki hak akses administrator.");
        set_sedang_memuat(false);
        return;
      }
      router.push("/admin/dashboard");
    } catch (err) {
      set_pesan_error(
        messageFromError(
          err,
          "Gagal masuk. Periksa kembali email dan kata sandi Anda."
        )
      );
      set_sedang_memuat(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] sm:bg-white flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[1180px] sm:bg-[#F4F7FA] sm:rounded-[32px] sm:px-14 sm:py-11 space-y-5 sm:space-y-8">
        {/* Badge Pemerintah Kota Bogor */}
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-2 px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-xl bg-white shadow-sm border border-slate-100 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-slate-800 text-center">
            <XCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#16A34A] shrink-0" />
            <span>PEMERINTAH KOTA BOGOR • LAYANAN KESEHATAN RESMI</span>
          </div>
        </div>

        {/* Grid 2 Kolom */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Panel Kiri (Hanya tampil di Desktop) */}
          <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#005B5C] via-[#006E6D] to-[#00837B] text-white p-8 flex-col justify-between min-h-[480px]">
            <div className="w-48 h-48 rounded-full bg-white/10 absolute -top-10 -right-10 pointer-events-none" />
            <div className="w-56 h-56 rounded-full bg-white/10 absolute -bottom-16 -left-16 pointer-events-none" />

            <div className="relative z-10 space-y-7">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 transition hover:opacity-90 py-1"
              >
                <img
                  src="/images/logo-bogorsehat.png"
                  alt="Bogor Sehat"
                  className="h-8 sm:h-9 w-auto object-contain brightness-0 invert"
                  style={{ filter: "brightness(0) invert(1)" }}
                />
              </Link>

              <div className="space-y-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/90">
                  KAPABILITAS MODUL PORTAL:
                </p>

                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h3 className="text-xs sm:text-[13px] font-bold text-white">
                        Kelola Master Data GIS Faskes
                      </h3>
                      <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                        Pembaruan koordinat spasial, status akreditasi, &amp;
                        radius layanan darurat.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h3 className="text-xs sm:text-[13px] font-bold text-white">
                        Monitoring Real-Time Layanan &amp; BPJS
                      </h3>
                      <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                        Sinkronisasi data faskes, ketersediaan sarana medis,
                        dan integrasi rute Google Maps.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h3 className="text-xs sm:text-[13px] font-bold text-white">
                        Validasi &amp; Moderasi Laporan
                      </h3>
                      <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                        Verifikasi masukan warga, keluhan faskes, serta ulasan
                        komunitas secara terpusat.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Panel Kanan: Form Login */}
          <div className="lg:col-span-7 bg-white rounded-2xl sm:rounded-[22px] shadow-[0_8px_30px_rgba(0,0,0,0.03)] border border-slate-100 p-5 sm:p-11 flex flex-col justify-center">
            <div className="max-w-lg w-full mx-auto space-y-5 sm:space-y-6">
              {/* Logo ringkas khusus Mobile */}
              <div className="lg:hidden flex items-center pb-2 border-b border-slate-100">
                <Link href="/" className="inline-flex items-center">
                  <img
                    src="/images/logo-bogorsehat.png"
                    alt="Bogor Sehat"
                    className="h-8 w-auto object-contain"
                  />
                </Link>
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007E7A]">
                  <Shield className="w-3.5 h-3.5" />
                  <span>AKSES PORTAL ADMINISTRATOR</span>
                </div>

                <h1 className="text-2xl sm:text-[28px] font-extrabold text-slate-900">
                  Autentikasi Petugas
                </h1>

                <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
                  Silakan masukkan akun resmi yang telah divalidasi oleh Dinas
                  Kesehatan Kota Bogor.
                </p>
              </div>

              {/* Notifikasi Error */}
              {pesan_error && (
                <FormAlert
                  tipe="error"
                  pesan={pesan_error}
                  onClose={() => set_pesan_error(null)}
                />
              )}

              <form onSubmit={tangani_submit_login} className="space-y-5 pt-1">
                <FormInput
                  label="ALAMAT EMAIL DINAS / EMAIL TERDAFTAR"
                  type="email"
                  required
                  value={email_petugas}
                  onChange={(e) => set_email_petugas(e.target.value)}
                  placeholder="admin@bogorsehat.test"
                  icon={Mail}
                />

                <FormPassword
                  label="KATA SANDI"
                  required
                  value={kata_sandi_petugas}
                  onChange={(e) => set_kata_sandi_petugas(e.target.value)}
                  placeholder="••••••••"
                  icon={Lock}
                />

                <button
                  type="submit"
                  disabled={sedang_memuat}
                  className="w-full h-12 rounded-xl bg-[#007E7A] hover:bg-[#006965] text-white text-sm font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {sedang_memuat ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <span>Masuk ke Portal Admin</span>
                  )}
                </button>
              </form>

              <div className="pt-2 border-t border-slate-100 flex justify-center">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#007E7A] transition py-1.5 px-3 rounded-lg hover:bg-slate-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Beranda</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
