"use client";

import React, {
  Suspense,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChevronRight,
  MapPin,
  Navigation,
  X,
  ExternalLink,
  Loader2,
  Radar,
  SlidersHorizontal,
  Building2,
  Route,
  Car,
  Bike,
  Footprints,
  Crosshair,
  RotateCcw,
  Search,
  LocateFixed,
  ArrowRight,
} from "lucide-react";
import type { DataFaskesItem } from "@/data/data_faskes";
import { lokasi_default_pengguna } from "@/data/data_faskes";
import {
  DATA_WILAYAH,
  BOGOR_DEFAULT_CENTER,
  BOGOR_DEFAULT_ZOOM,
  isInsideBogor,
} from "@/data/data_wilayah";
import { getFaskesVisual } from "@/components/ui/faskes_thumbnail";
import PetaLeaflet, { RutePetaConfig } from "@/components/map/peta_leaflet";
import FilterWilayah, {
  FilterWilayahValue,
} from "@/components/map/FilterWilayah";
import { SearchInput } from "@/components/ui/SearchInput";
import { api, mapApiFaskesToItem, messageFromError } from "@/lib/api";
import { BPJS_STATUS_CLASS, BPJS_STATUS_SHORT } from "@/lib/bpjsStatus";
import { useFaskes } from "@/context/FaskesContext";
import {
  cariLokasiBogor,
  cariRuteJalan,
  formatDurasiRute,
  formatJarakRute,
  HasilRute,
  TitikKoordinat,
  TransportMode,
} from "@/lib/routing";

function hitungJarakKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const SIDEBAR_BATCH_SIZE = 30;

function PetaInteraktifKonten() {
  const searchParams = useSearchParams();
  const ruteQueryId = searchParams.get("rute");
  const faskesQueryId = searchParams.get("faskes");

  const { lokasiPengguna, deteksiLokasiGPS, memuatGPS } = useFaskes();
  const [daftarFaskes, setDaftarFaskes] = useState<DataFaskesItem[]>([]);
  const [pesanKesalahan, setPesanKesalahan] = useState<string | null>(null);
  const [kata_kunci_lokasi, set_kata_kunci_lokasi] = useState("");
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [tampilBuffer, setTampilBuffer] = useState<boolean>(true);
  const [hanyaDalamRadius, setHanyaDalamRadius] = useState<boolean>(false);
  const [faskes_terpilih, set_faskes_terpilih] =
    useState<DataFaskesItem | null>(null);
  const [sedangMemuat, setSedangMemuat] = useState(true);
  const [jumlahTampilSidebar, setJumlahTampilSidebar] =
    useState(SIDEBAR_BATCH_SIZE);
  const [tampilFilter, setTampilFilter] = useState(false);

  // Navigasi tab & drawer mobile
  const [tabSidebar, setTabSidebar] = useState<"jelajah" | "rute">(
    ruteQueryId ? "rute" : "jelajah"
  );
  const [panelMobileTerbuka, setPanelMobileTerbuka] = useState(false);

  // State filter wilayah
  const [filterWilayah, setFilterWilayah] = useState<FilterWilayahValue>({
    wilayahId: null,
    kecamatan: null,
  });

  // State Pencarian Rute
  const [asalKustom, setAsalKustom] = useState<TitikKoordinat | null>(null);
  const [kataKunciAsal, setKataKunciAsal] = useState("");
  const [hasilCariAsal, setHasilCariAsal] = useState<TitikKoordinat[]>([]);
  const [sedangCariAsal, setSedangCariAsal] = useState(false);
  const [modePilihTitikAsal, setModePilihTitikAsal] = useState(false);

  const [tujuanRute, setTujuanRute] = useState<DataFaskesItem | null>(null);
  const [kataKunciTujuan, setKataKunciTujuan] = useState("");
  const [modeTransportasi, setModeTransportasi] =
    useState<TransportMode>("driving");
  const [hasilRute, setHasilRute] = useState<HasilRute | null>(null);
  const [sedangHitungRute, setSedangHitungRute] = useState(false);
  const [errorRute, setErrorRute] = useState<string | null>(null);

  const ruteQueryDitanganiRef = useRef<string | null>(null);
  const faskesQueryDitanganiRef = useRef<string | null>(null);
  const ruteAbortRef = useRef<AbortController | null>(null);

  // Hitung apakah pengguna di luar Bogor
  const diluarBogor = useMemo(() => {
    const lat = lokasiPengguna.latitude;
    const lng = lokasiPengguna.longitude;
    if (
      lat === lokasi_default_pengguna.latitude &&
      lng === lokasi_default_pengguna.longitude
    ) {
      return false;
    }
    return !isInsideBogor(lat, lng);
  }, [lokasiPengguna.latitude, lokasiPengguna.longitude]);

  // Pusat buffer selalu tetap di dalam area Bogor agar tidak hilang saat GPS di luar Bogor
  const pusatBuffer = useMemo<[number, number]>(() => {
    if (isInsideBogor(lokasiPengguna.latitude, lokasiPengguna.longitude)) {
      return [lokasiPengguna.latitude, lokasiPengguna.longitude];
    }
    return BOGOR_DEFAULT_CENTER;
  }, [lokasiPengguna.latitude, lokasiPengguna.longitude]);

  // Titik asal aktif untuk pencarian rute
  const titikAsalAktif = useMemo<TitikKoordinat>(() => {
    if (asalKustom) return asalKustom;
    return {
      lat: lokasiPengguna.latitude || lokasi_default_pengguna.latitude,
      lng: lokasiPengguna.longitude || lokasi_default_pengguna.longitude,
      label: lokasiPengguna.nama_jalan || "Lokasi Anda Saat Ini",
    };
  }, [
    asalKustom,
    lokasiPengguna.latitude,
    lokasiPengguna.longitude,
    lokasiPengguna.nama_jalan,
  ]);

  // Ambil data faskes dari API (jika GPS di luar Bogor, tetap tarik faskes Bogor)
  useEffect(() => {
    let aktif = true;

    async function muatPeta() {
      setSedangMemuat(true);
      try {
        const dalamBogor = isInsideBogor(
          lokasiPengguna.latitude,
          lokasiPengguna.longitude
        );
        const lat = dalamBogor
          ? lokasiPengguna.latitude
          : BOGOR_DEFAULT_CENTER[0];
        const lng = dalamBogor
          ? lokasiPengguna.longitude
          : BOGOR_DEFAULT_CENTER[1];

        const res = await api.getNearbyFaskes(lat, lng, 50, { compact: true });

        if (aktif && res && res.length > 0) {
          const mapped = res.map((f, i) => mapApiFaskesToItem(f, i));
          setDaftarFaskes(mapped);
          set_faskes_terpilih((prev) => prev ?? mapped[0]);
        }
      } catch (err) {
        if (aktif) {
          setPesanKesalahan(
            messageFromError(err, "Gagal memuat titik faskes dari server.")
          );
        }
      } finally {
        if (aktif) setSedangMemuat(false);
      }
    }

    muatPeta();

    return () => {
      aktif = false;
    };
  }, [lokasiPengguna.latitude, lokasiPengguna.longitude]);

  // Fungsi hitung rute
  const jalankanPencarianRute = useCallback(
    async (
      targetFaskes: DataFaskesItem,
      asalOverride?: TitikKoordinat,
      modeOverride?: TransportMode
    ) => {
      const asalPakai = asalOverride ?? titikAsalAktif;
      const modePakai = modeOverride ?? modeTransportasi;

      ruteAbortRef.current?.abort();
      const controller = new AbortController();
      ruteAbortRef.current = controller;

      setTujuanRute(targetFaskes);
      set_faskes_terpilih(targetFaskes);
      setTabSidebar("rute");
      setSedangHitungRute(true);
      setErrorRute(null);

      try {
        const hasil = await cariRuteJalan(
          asalPakai,
          {
            lat: targetFaskes.latitude,
            lng: targetFaskes.longitude,
            label: targetFaskes.nama_faskes,
          },
          modePakai,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setHasilRute(hasil);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorRute(
            messageFromError(err, "Gagal menghitung rute ke faskes tujuan.")
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setSedangHitungRute(false);
        }
      }
    },
    [titikAsalAktif, modeTransportasi]
  );

  // Tangani query URL ?rute=<id> atau ?faskes=<id>
  useEffect(() => {
    if (daftarFaskes.length === 0) return;

    if (ruteQueryId && ruteQueryDitanganiRef.current !== ruteQueryId) {
      const target = daftarFaskes.find(
        (f) => String(f.id_faskes) === ruteQueryId
      );
      if (target) {
        ruteQueryDitanganiRef.current = ruteQueryId;
        jalankanPencarianRute(target);
        if (typeof window !== "undefined" && window.innerWidth < 1024) {
          setPanelMobileTerbuka(true);
        }
      }
      return;
    }

    if (faskesQueryId && faskesQueryDitanganiRef.current !== faskesQueryId) {
      const target = daftarFaskes.find(
        (f) => String(f.id_faskes) === faskesQueryId
      );
      if (target) {
        faskesQueryDitanganiRef.current = faskesQueryId;
        set_faskes_terpilih(target);
      }
    }
  }, [daftarFaskes, ruteQueryId, faskesQueryId, jalankanPencarianRute]);

  // Pencarian alamat/tempat asal di Bogor (Nominatim + fallback faskes)
  useEffect(() => {
    const q = kataKunciAsal.trim();
    if (q.length < 3) {
      setHasilCariAsal([]);
      setSedangCariAsal(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSedangCariAsal(true);
      const hasilGeo = await cariLokasiBogor(q, controller.signal);
      if (controller.signal.aborted) return;

      const qLower = q.toLowerCase();
      const cocokFaskes: TitikKoordinat[] = daftarFaskes
        .filter(
          (f) =>
            f.nama_faskes.toLowerCase().includes(qLower) ||
            f.kecamatan.toLowerCase().includes(qLower)
        )
        .slice(0, 3)
        .map((f) => ({
          lat: f.latitude,
          lng: f.longitude,
          label: f.nama_faskes,
        }));

      setHasilCariAsal([...cocokFaskes, ...hasilGeo].slice(0, 6));
      setSedangCariAsal(false);
    }, 380);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kataKunciAsal, daftarFaskes]);

  // Saring daftar faskes untuk tab jelajah
  const daftar_faskes_terfilter = useMemo(() => {
    if (filterWilayah.wilayahId && !filterWilayah.kecamatan) {
      return [];
    }

    const query = kata_kunci_lokasi.trim().toLowerCase();

    return daftarFaskes.filter((faskes_item) => {
      if (hanyaDalamRadius) {
        const jarak = hitungJarakKm(
          pusatBuffer[0],
          pusatBuffer[1],
          faskes_item.latitude,
          faskes_item.longitude
        );
        if (jarak > radiusKm) return false;
      }

      if (filterWilayah.wilayahId) {
        if (filterWilayah.kecamatan && filterWilayah.kecamatan !== "SEMUA") {
          if (
            faskes_item.kecamatan.toLowerCase() !==
            filterWilayah.kecamatan.toLowerCase()
          ) {
            return false;
          }
        } else if (filterWilayah.kecamatan === "SEMUA") {
          const wilayah = DATA_WILAYAH.find(
            (w) => w.id === filterWilayah.wilayahId
          );
          if (wilayah) {
            const kecamatanLower = wilayah.kecamatan.map((k) =>
              k.toLowerCase()
            );
            if (!kecamatanLower.includes(faskes_item.kecamatan.toLowerCase())) {
              return false;
            }
          }
        }
      }

      if (!query) return true;
      return (
        faskes_item.nama_faskes.toLowerCase().includes(query) ||
        faskes_item.alamat_lengkap.toLowerCase().includes(query) ||
        faskes_item.kecamatan.toLowerCase().includes(query) ||
        faskes_item.kategori_faskes.toLowerCase().includes(query) ||
        faskes_item.daftar_poli.some((poli) =>
          poli.toLowerCase().includes(query)
        )
      );
    });
  }, [
    kata_kunci_lokasi,
    daftarFaskes,
    hanyaDalamRadius,
    radiusKm,
    pusatBuffer,
    filterWilayah,
  ]);

  // Kandidat tujuan rute berdasarkan pencarian di tab Cari Rute
  const kandidatTujuanRute = useMemo(() => {
    const q = kataKunciTujuan.trim().toLowerCase();
    if (!q) return daftarFaskes.slice(0, 8);
    return daftarFaskes
      .filter(
        (f) =>
          f.nama_faskes.toLowerCase().includes(q) ||
          f.kecamatan.toLowerCase().includes(q) ||
          f.kategori_faskes.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [daftarFaskes, kataKunciTujuan]);

  const tanganiPilihFaskes = useCallback((item_dipilih: DataFaskesItem) => {
    set_faskes_terpilih(item_dipilih);
    setTampilFilter(false);
  }, []);

  const tanganiKlikPetaAsal = useCallback(
    (lat: number, lng: number) => {
      const asalBaru: TitikKoordinat = {
        lat,
        lng,
        label: `Titik Peta (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      };
      setAsalKustom(asalBaru);
      setKataKunciAsal("");
      setHasilCariAsal([]);
      setModePilihTitikAsal(false);
      if (tujuanRute) {
        jalankanPencarianRute(tujuanRute, asalBaru);
      }
    },
    [tujuanRute, jalankanPencarianRute]
  );

  const resetRute = () => {
    ruteAbortRef.current?.abort();
    setHasilRute(null);
    setErrorRute(null);
    setModePilihTitikAsal(false);
  };

  useEffect(() => {
    setJumlahTampilSidebar(SIDEBAR_BATCH_SIZE);
  }, [daftar_faskes_terfilter]);

  const daftarSidebarTampil = useMemo(
    () => daftar_faskes_terfilter.slice(0, jumlahTampilSidebar),
    [daftar_faskes_terfilter, jumlahTampilSidebar]
  );

  const tanganiScrollSidebar = (e: React.UIEvent<HTMLDivElement>) => {
    if (jumlahTampilSidebar >= daftar_faskes_terfilter.length) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      setJumlahTampilSidebar((prev) =>
        Math.min(prev + SIDEBAR_BATCH_SIZE, daftar_faskes_terfilter.length)
      );
    }
  };

  // Reset pilihan faskes saat berpindah wilayah tapi belum memilih kecamatan
  useEffect(() => {
    if (filterWilayah.wilayahId && !filterWilayah.kecamatan) {
      set_faskes_terpilih(null);
    }
  }, [filterWilayah.wilayahId, filterWilayah.kecamatan]);

  // Hitung bounds dan GeoJSON layers berdasarkan filter aktif
  const { fitBounds, geojsonLayers } = useMemo(() => {
    const wilayah = DATA_WILAYAH.find((w) => w.id === filterWilayah.wilayahId);

    if (!wilayah) {
      return { fitBounds: null, geojsonLayers: [] };
    }

    const layers = [
      {
        url: wilayah.geojsonFile,
        sorotKecamatan:
          filterWilayah.kecamatan && filterWilayah.kecamatan !== "SEMUA"
            ? filterWilayah.kecamatan
            : undefined,
        onKecamatanClick: (namaKec: string) => {
          setFilterWilayah((prev) => ({
            ...prev,
            kecamatan:
              prev.kecamatan?.toLowerCase() === namaKec.toLowerCase()
                ? null
                : namaKec,
          }));
        },
      },
    ];

    return {
      fitBounds: wilayah.bounds as [[number, number], [number, number]],
      geojsonLayers: layers,
    };
  }, [filterWilayah]);

  const sedangModeRute = Boolean(hasilRute && tujuanRute);

  const daftar_faskes_peta = useMemo(() => {
    if (sedangModeRute && tujuanRute) {
      return [tujuanRute];
    }
    return daftar_faskes_terfilter;
  }, [sedangModeRute, tujuanRute, daftar_faskes_terfilter]);

  const rutePetaConfig = useMemo<RutePetaConfig | null>(() => {
    if (!hasilRute || !tujuanRute) return null;
    return {
      coordinates: hasilRute.coordinates,
      asal: [titikAsalAktif.lat, titikAsalAktif.lng],
      asalLabel: titikAsalAktif.label,
      tujuan: [tujuanRute.latitude, tujuanRute.longitude],
      tujuanLabel: tujuanRute.nama_faskes,
      isEstimasi: hasilRute.sumber === "estimasi",
    };
  }, [hasilRute, tujuanRute, titikAsalAktif]);

  const pusatAwal: [number, number] = BOGOR_DEFAULT_CENTER;

  const googleMapsUrl = tujuanRute
    ? `https://www.google.com/maps/dir/?api=1&origin=${titikAsalAktif.lat},${titikAsalAktif.lng}&destination=${tujuanRute.latitude},${tujuanRute.longitude}&travelmode=${
        modeTransportasi === "foot"
          ? "walking"
          : modeTransportasi === "cycling"
          ? "bicycling"
          : "driving"
      }`
    : "";

  const isiPanelSidebar = (
    <div className="flex flex-col h-full min-h-0 space-y-2.5">
      {/* Header + Tab Switch */}
      <div className="space-y-2 shrink-0">
        <div className="flex items-center justify-between pt-0.5">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 leading-tight flex items-center gap-1.5">
              <span>Peta Faskes</span>
              {sedangMemuat && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#007E7A]" />
              )}
            </h2>
            <p className="text-[10px] text-slate-500 font-medium">
              {tabSidebar === "rute"
                ? "Pencarian rute ke fasilitas kesehatan"
                : filterWilayah.wilayahId && !filterWilayah.kecamatan
                ? "Pilih kecamatan di peta"
                : `${daftar_faskes_terfilter.length} faskes terpetakan`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {tabSidebar === "jelajah" && (
              <button
                type="button"
                onClick={() => setTampilFilter((v) => !v)}
                title="Tampilkan panel filter & buffer"
                className={`p-1.5 rounded-lg transition ${
                  tampilFilter || filterWilayah.wilayahId || hanyaDalamRadius
                    ? "bg-[#007E7A] text-white"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setPanelMobileTerbuka(false)}
              className="lg:hidden p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
              aria-label="Tutup panel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Switcher Tab: Jelajah vs Cari Rute */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90">
          <button
            type="button"
            onClick={() => {
              setTabSidebar("jelajah");
              setModePilihTitikAsal(false);
            }}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
              tabSidebar === "jelajah"
                ? "bg-white text-[#007E7A] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Jelajah &amp; Buffer</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTabSidebar("rute");
              if (!tujuanRute && faskes_terpilih) {
                setTujuanRute(faskes_terpilih);
              }
            }}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
              tabSidebar === "rute"
                ? "bg-white text-[#007E7A] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>Cari Rute</span>
          </button>
        </div>
      </div>

      {tabSidebar === "jelajah" ? (
        <>
          {/* Panel Filter & Buffer (toggle) */}
          {tampilFilter ? (
            <div className="space-y-2.5 shrink-0">
              <FilterWilayah
                value={filterWilayah}
                onChange={setFilterWilayah}
              />

              {/* Radius / Buffer GIS */}
              <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                    <Radar className="w-3.5 h-3.5 text-[#007E7A]" />
                    <span>Buffer Radius GIS</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#007E7A]/10 text-[#007E7A] text-[10px] font-extrabold">
                    {radiusKm} km (~{radiusKm * 3} mnt)
                  </span>
                </div>

                <input
                  type="range"
                  min={1}
                  max={20}
                  step={1}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#007E7A]"
                />

                <div className="flex items-center justify-between gap-1">
                  {[1, 3, 5, 10, 20].map((nilai) => (
                    <button
                      key={nilai}
                      type="button"
                      onClick={() => setRadiusKm(nilai)}
                      className={`flex-1 py-1 rounded-lg text-[10px] font-bold transition ${
                        radiusKm === nilai
                          ? "bg-[#007E7A] text-white shadow-sm"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {nilai}km
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 cursor-pointer">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Tampilkan lingkaran buffer
                  </span>
                  <input
                    type="checkbox"
                    checked={tampilBuffer || hanyaDalamRadius}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setTampilBuffer(next);
                      if (!next) setHanyaDalamRadius(false);
                    }}
                    className="w-4 h-4 rounded border-slate-300 cursor-pointer accent-[#007E7A]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Saring hanya dalam radius
                  </span>
                  <input
                    type="checkbox"
                    checked={hanyaDalamRadius}
                    onChange={(e) => {
                      setHanyaDalamRadius(e.target.checked);
                      if (e.target.checked) setTampilBuffer(true);
                    }}
                    className="w-4 h-4 rounded border-slate-300 cursor-pointer accent-[#007E7A]"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="shrink-0 space-y-2">
              <SearchInput
                value={kata_kunci_lokasi}
                onChange={set_kata_kunci_lokasi}
                placeholder="Cari faskes, poli, alamat..."
                className="!h-9 bg-slate-100/90 text-xs border border-slate-200/80 focus:border-[#007E7A] focus:ring-[#007E7A]/25"
                containerClassName="shrink-0"
              />
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTampilFilter(true)}
                  className={`text-[10px] font-bold rounded-full px-2.5 py-1 border flex items-center gap-1 transition ${
                    tampilBuffer || hanyaDalamRadius
                      ? "bg-[#E6F4F3] border-[#B3DFDD] text-[#007E7A]"
                      : "bg-slate-50 border-slate-200 text-slate-600"
                  }`}
                >
                  <Radar className="w-3 h-3" />
                  <span>
                    Buffer {radiusKm} km {hanyaDalamRadius ? "(Aktif)" : ""}
                  </span>
                </button>
                {filterWilayah.wilayahId && (
                  <span className="text-[10px] font-semibold text-[#047857] bg-emerald-50 border border-emerald-200/60 rounded-full px-2 py-0.5 flex items-center gap-1">
                    {filterWilayah.kecamatan === "SEMUA"
                      ? `Semua Kec. (${
                          DATA_WILAYAH.find(
                            (w) => w.id === filterWilayah.wilayahId
                          )?.nama
                        })`
                      : filterWilayah.kecamatan
                      ? `Kec. ${filterWilayah.kecamatan}`
                      : `${
                          DATA_WILAYAH.find(
                            (w) => w.id === filterWilayah.wilayahId
                          )?.nama
                        } (Pilih Kec.)`}
                    <button
                      type="button"
                      onClick={() =>
                        setFilterWilayah({ wilayahId: null, kecamatan: null })
                      }
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Daftar Kartu Faskes */}
          <div
            onScroll={tanganiScrollSidebar}
            className="flex-1 overflow-y-auto pr-1 space-y-2 min-h-0"
          >
            {filterWilayah.wilayahId && !filterWilayah.kecamatan ? (
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-center space-y-2.5 my-2">
                <div className="w-8 h-8 rounded-xl bg-[#059669] text-white flex items-center justify-center mx-auto shadow-xs">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-slate-900">
                    Pilih Kecamatan di{" "}
                    {
                      DATA_WILAYAH.find(
                        (w) => w.id === filterWilayah.wilayahId
                      )?.nama
                    }
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Klik salah satu bidang wilayah kecamatan pada peta atau pilih
                    dari dropdown untuk melihat faskes.
                  </p>
                </div>
              </div>
            ) : sedangMemuat ? (
              <div className="py-12 px-4 text-center text-slate-400 space-y-2.5">
                <Loader2 className="w-6 h-6 mx-auto animate-spin text-[#007E7A]" />
                <p className="text-xs font-semibold text-slate-600">
                  Memuat data faskes...
                </p>
              </div>
            ) : daftar_faskes_terfilter.length === 0 ? (
              <div className="p-5 text-center text-slate-400 space-y-1.5">
                <Building2 className="w-6 h-6 mx-auto text-slate-300" />
                <p className="text-xs font-medium">
                  Tidak ada faskes yang cocok.
                </p>
              </div>
            ) : (
              <>
                {daftarSidebarTampil.map((faskes_item) => {
                  const sedang_dipilih =
                    faskes_terpilih?.id_faskes === faskes_item.id_faskes;
                  const { iconBgClass, labelColorClass, Icon } =
                    getFaskesVisual(faskes_item.kategori_faskes);

                  return (
                    <div
                      key={faskes_item.id_faskes}
                      onClick={() => tanganiPilihFaskes(faskes_item)}
                      className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 select-none ${
                        sedang_dipilih
                          ? "bg-teal-50/40 border-[#007E7A] shadow-sm ring-1 ring-[#007E7A]"
                          : "bg-white/80 border-slate-200/90 hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white ${iconBgClass}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>

                          <div className="min-w-0">
                            <h3
                              className={`text-xs font-extrabold leading-tight line-clamp-1 ${
                                sedang_dipilih
                                  ? "text-[#007E7A]"
                                  : "text-slate-900"
                              }`}
                            >
                              {faskes_item.nama_faskes}
                            </h3>
                            <p className="text-[9px] text-slate-400 font-medium leading-tight mt-0.5 truncate">
                              <span className={`font-bold ${labelColorClass}`}>
                                {faskes_item.label_singkat_kategori}
                              </span>{" "}
                              • {faskes_item.jarak_km} • {faskes_item.kecamatan}
                            </p>
                          </div>
                        </div>

                        <ChevronRight
                          className={`w-3.5 h-3.5 shrink-0 transition ${
                            sedang_dipilih
                              ? "text-[#007E7A] translate-x-0.5"
                              : "text-slate-400"
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span
                            className={`px-1 py-[1px] rounded text-[8px] font-bold border leading-none ${
                              BPJS_STATUS_CLASS[faskes_item.bpjs_status]
                            }`}
                          >
                            {BPJS_STATUS_SHORT[faskes_item.bpjs_status]}
                          </span>
                          {faskes_item.status_igd_24jam && (
                            <span className="px-1 py-[1px] rounded bg-rose-50 text-rose-700 text-[8px] font-bold border border-rose-200 leading-none">
                              UGD 24J
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            jalankanPencarianRute(faskes_item);
                          }}
                          className="px-2 py-0.5 rounded-md bg-teal-50 hover:bg-[#007E7A] text-[#007E7A] hover:text-white text-[9px] font-extrabold flex items-center gap-1 transition"
                        >
                          <Navigation className="w-2.5 h-2.5" />
                          <span>Lihat Rute</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {jumlahTampilSidebar < daftar_faskes_terfilter.length && (
                  <button
                    type="button"
                    onClick={() =>
                      setJumlahTampilSidebar((prev) =>
                        Math.min(
                          prev + SIDEBAR_BATCH_SIZE,
                          daftar_faskes_terfilter.length
                        )
                      )
                    }
                    className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition"
                  >
                    Muat lebih ({daftarSidebarTampil.length}/
                    {daftar_faskes_terfilter.length})
                  </button>
                )}
              </>
            )}
          </div>
        </>
      ) : (
        /* TAB CARI RUTE */
        <div className="flex-1 overflow-y-auto pr-1 space-y-3 min-h-0">
          {/* Titik Awal */}
          <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-full bg-[#0F766E] text-white text-[9px] font-black flex items-center justify-center">
                  A
                </span>
                <span>Titik Awal</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAsalKustom(null);
                    setModePilihTitikAsal(false);
                    deteksiLokasiGPS();
                    if (tujuanRute) {
                      jalankanPencarianRute(tujuanRute, {
                        lat:
                          lokasiPengguna.latitude ||
                          lokasi_default_pengguna.latitude,
                        lng:
                          lokasiPengguna.longitude ||
                          lokasi_default_pengguna.longitude,
                        label:
                          lokasiPengguna.nama_jalan || "Lokasi Anda Saat Ini",
                      });
                    }
                  }}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-[#007E7A] text-[10px] font-bold text-[#007E7A] flex items-center gap-1 transition"
                  title="Gunakan GPS perangkat"
                >
                  <LocateFixed className="w-2.5 h-2.5" />
                  <span>{memuatGPS ? "GPS..." : "GPS"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !modePilihTitikAsal;
                    setModePilihTitikAsal(next);
                    if (next) setPanelMobileTerbuka(false);
                  }}
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 transition ${
                    modePilihTitikAsal
                      ? "bg-[#007E7A] border-[#007E7A] text-white"
                      : "bg-white border-slate-200 hover:border-[#007E7A] text-slate-700"
                  }`}
                  title="Klik langsung pada peta untuk menentukan titik awal"
                >
                  <Crosshair className="w-2.5 h-2.5" />
                  <span>Pilih Peta</span>
                </button>
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 text-[11px] font-semibold text-slate-700 truncate">
              {titikAsalAktif.label}
            </div>

            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={kataKunciAsal}
                onChange={(e) => setKataKunciAsal(e.target.value)}
                placeholder="Cari alamat/tempat awal di Bogor..."
                className="w-full h-8 pl-7 pr-7 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#007E7A]"
              />
              {kataKunciAsal && (
                <button
                  type="button"
                  onClick={() => {
                    setKataKunciAsal("");
                    setHasilCariAsal([]);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {sedangCariAsal && (
              <div className="text-[10px] text-slate-500 flex items-center gap-1.5 px-1">
                <Loader2 className="w-3 h-3 animate-spin text-[#007E7A]" />
                <span>Mencari lokasi...</span>
              </div>
            )}

            {hasilCariAsal.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {hasilCariAsal.map((item, idx) => (
                  <button
                    key={`${item.lat}-${item.lng}-${idx}`}
                    type="button"
                    onClick={() => {
                      setAsalKustom(item);
                      setKataKunciAsal("");
                      setHasilCariAsal([]);
                      if (tujuanRute) {
                        jalankanPencarianRute(tujuanRute, item);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:bg-teal-50 hover:text-[#007E7A] flex items-center gap-1.5 transition"
                  >
                    <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Titik Tujuan (Faskes) */}
          <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2">
            <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
                B
              </span>
              <span>Faskes Tujuan</span>
            </span>

            {tujuanRute ? (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-[11px]">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {tujuanRute.nama_faskes}
                  </div>
                  <div className="text-[9px] text-slate-500 truncate">
                    {tujuanRute.kategori_faskes} • {tujuanRute.kecamatan}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTujuanRute(null);
                    resetRute();
                  }}
                  className="text-slate-400 hover:text-rose-600 shrink-0"
                  title="Ganti tujuan"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">
                Pilih faskes tujuan di bawah atau klik pin faskes di peta.
              </p>
            )}

            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={kataKunciTujuan}
                onChange={(e) => setKataKunciTujuan(e.target.value)}
                placeholder="Cari faskes tujuan..."
                className="w-full h-8 pl-7 pr-7 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#007E7A]"
              />
              {kataKunciTujuan && (
                <button
                  type="button"
                  onClick={() => setKataKunciTujuan("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {(!tujuanRute || kataKunciTujuan.trim().length > 0) && (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {kandidatTujuanRute.length === 0 ? (
                  <div className="p-2 text-[10px] text-slate-400 text-center">
                    Faskes tidak ditemukan
                  </div>
                ) : (
                  kandidatTujuanRute.map((f) => (
                    <button
                      key={f.id_faskes}
                      type="button"
                      onClick={() => {
                        setKataKunciTujuan("");
                        jalankanPencarianRute(f);
                      }}
                      className="w-full px-2.5 py-1.5 text-left hover:bg-teal-50 transition flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-800 truncate">
                          {f.nama_faskes}
                        </div>
                        <div className="text-[9px] text-slate-400 truncate">
                          {f.kategori_faskes} • {f.kecamatan}
                        </div>
                      </div>
                      <ArrowRight className="w-3 h-3 text-[#007E7A] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Mode Transportasi */}
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "driving", label: "Kendaraan", Icon: Car },
                { id: "cycling", label: "Sepeda", Icon: Bike },
                { id: "foot", label: "Jalan Kaki", Icon: Footprints },
              ] as const
            ).map(({ id, label, Icon }) => {
              const aktif = modeTransportasi === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setModeTransportasi(id);
                    if (tujuanRute) {
                      jalankanPencarianRute(tujuanRute, undefined, id);
                    }
                  }}
                  className={`py-2 px-1.5 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-1 transition ${
                    aktif
                      ? "bg-[#E6F4F3] border-[#007E7A] text-[#007E7A]"
                      : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tombol Cari Rute */}
          <button
            type="button"
            disabled={!tujuanRute || sedangHitungRute}
            onClick={() => tujuanRute && jalankanPencarianRute(tujuanRute)}
            className="w-full py-2.5 px-3 rounded-xl bg-[#007E7A] hover:bg-[#006965] disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition"
          >
            {sedangHitungRute ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menghitung Rute...</span>
              </>
            ) : (
              <>
                <Navigation className="w-3.5 h-3.5" />
                <span>Tampilkan Rute di Peta</span>
              </>
            )}
          </button>

          {errorRute && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
              {errorRute}
            </div>
          )}

          {/* Ringkasan & Langkah Arah Rute */}
          {hasilRute && tujuanRute && (
            <div className="rounded-xl border border-teal-200/80 bg-teal-50/40 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-base font-black text-slate-900 leading-tight">
                    {formatDurasiRute(hasilRute.durasiDetik)}{" "}
                    <span className="text-xs font-bold text-[#007E7A]">
                      ({formatJarakRute(hasilRute.jarakMeter)})
                    </span>
                  </div>
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-white border border-teal-200 text-[#007E7A]">
                    {hasilRute.sumber === "osrm"
                      ? "Rute Jalan OpenStreetMap"
                      : "Estimasi Garis Lurus"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetRute}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-rose-600 transition"
                  title="Hapus rute dari peta"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {googleMapsUrl && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-1.5 px-3 rounded-lg bg-white border border-slate-200 hover:border-[#007E7A] text-[#007E7A] text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Arahkan (Google Maps)</span>
                </a>
              )}

              {hasilRute.langkah.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-teal-200/60">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Petunjuk Arah ({hasilRute.langkah.length} langkah)
                  </div>
                  <ol className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {hasilRute.langkah.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[11px] bg-white/80 rounded-lg px-2 py-1.5 border border-slate-100"
                      >
                        <span className="w-4 h-4 rounded-full bg-slate-100 text-slate-600 text-[9px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-800 leading-snug">
                            {step.instruksi}
                          </div>
                          {step.jarakMeter > 0 && (
                            <div className="text-[9px] text-slate-400">
                              {formatJarakRute(step.jarakMeter)}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative w-full h-[calc(100dvh-76px)] max-h-[calc(100dvh-76px)] overflow-hidden select-none bg-[#E8EEF2]">
      {pesanKesalahan && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800 shadow-sm">
          {pesanKesalahan}
        </div>
      )}

      {/* Banner instruksi klik peta untuk titik awal */}
      {modePilihTitikAsal && (
        <div className="absolute top-14 lg:top-3 left-1/2 -translate-x-1/2 z-30 rounded-full border border-[#007E7A] bg-[#007E7A] px-4 py-1.5 text-[11px] font-bold text-white shadow-lg flex items-center gap-2">
          <Crosshair className="w-3.5 h-3.5" />
          <span>Klik pada peta untuk memilih titik awal rute</span>
          <button
            type="button"
            onClick={() => setModePilihTitikAsal(false)}
            className="ml-1 rounded-full bg-white/20 p-0.5 hover:bg-white/30"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Badge Luar Wilayah */}
      {diluarBogor && !modePilihTitikAsal && (
        <div className="absolute top-14 lg:top-3 left-1/2 -translate-x-1/2 z-20 rounded-full border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-[11px] font-semibold text-amber-800 shadow-sm flex items-center gap-1.5 max-w-[90vw]">
          <MapPin className="w-3 h-3 shrink-0" />
          <span className="truncate">
            Anda di luar Bogor — buffer dipusatkan di Kota Bogor
          </span>
        </div>
      )}

      {/* Tombol Akses Filter/Buffer & Cari Rute untuk Mobile (< lg) */}
      <div className="lg:hidden absolute top-3 left-3 right-3 z-20 flex items-center gap-2 pointer-events-none">
        <button
          type="button"
          onClick={() => {
            setTabSidebar("jelajah");
            setTampilFilter(true);
            setPanelMobileTerbuka(true);
          }}
          className="pointer-events-auto px-3 py-2 rounded-xl bg-white/95 backdrop-blur-md shadow-md border border-slate-200/80 text-xs font-bold text-slate-800 flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#007E7A]" />
          <span>Filter &amp; Buffer</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTabSidebar("rute");
            if (!tujuanRute && faskes_terpilih) {
              setTujuanRute(faskes_terpilih);
            }
            setPanelMobileTerbuka(true);
          }}
          className="pointer-events-auto px-3 py-2 rounded-xl bg-[#007E7A] text-white shadow-md text-xs font-bold flex items-center gap-1.5"
        >
          <Route className="w-3.5 h-3.5" />
          <span>Cari Rute</span>
        </button>
      </div>

      {/* Peta Leaflet */}
      <div className="absolute inset-0 z-0 w-full h-full overflow-hidden">
        <PetaLeaflet
          daftar_faskes={daftar_faskes_peta}
          faskes_terpilih={faskes_terpilih}
          zoom_awal={BOGOR_DEFAULT_ZOOM}
          tampilkan_kontrol_kanan_bawah={true}
          tampilkan_radius={!sedangModeRute && (tampilBuffer || hanyaDalamRadius)}
          radius_km={radiusKm}
          pusat_radius={pusatBuffer}
          rute_aktif={rutePetaConfig}
          mode_pilih_titik_asal={modePilihTitikAsal}
          saat_klik_peta={tanganiKlikPetaAsal}
          saat_pilih_faskes={tanganiPilihFaskes}
          geojson_layers={geojsonLayers}
          fit_bounds={fitBounds}
          pusat_awal={pusatAwal}
          batasi_bogor={true}
        />
      </div>

      {/* Panel Kiri Sidebar (Desktop) */}
      <aside className="hidden lg:flex absolute top-3 left-3 bottom-3 z-20 w-[320px] bg-white/95 backdrop-blur-md rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.1)] border border-white/80 p-3 flex-col justify-between overflow-hidden">
        {isiPanelSidebar}
      </aside>

      {/* Drawer / Sheet Panel untuk Mobile (< lg) */}
      {panelMobileTerbuka && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md h-[82dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 p-4 flex flex-col overflow-hidden">
            {isiPanelSidebar}
          </div>
        </div>
      )}

      {/* Kartu Faskes Terpilih Mengambang */}
      {faskes_terpilih && (
        <div className="absolute bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-[540px]">
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between gap-3 transition-all">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {(() => {
                const { iconBgClass, labelColorClass, badgeClass, Icon } =
                  getFaskesVisual(faskes_terpilih.kategori_faskes);
                return (
                  <>
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm ${iconBgClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 leading-none mb-0.5">
                        <span
                          className={`px-1.5 py-[1px] rounded border text-[9px] font-extrabold uppercase tracking-wider ${badgeClass} ${labelColorClass}`}
                        >
                          {faskes_terpilih.label_singkat_kategori.replace(
                            "\n",
                            " "
                          )}
                        </span>
                        <span
                          className={`px-1 py-[1px] rounded text-[8px] font-bold border leading-none ${
                            BPJS_STATUS_CLASS[faskes_terpilih.bpjs_status]
                          }`}
                        >
                          {BPJS_STATUS_SHORT[faskes_terpilih.bpjs_status]}
                        </span>
                        {faskes_terpilih.status_igd_24jam && (
                          <span className="px-1 py-[1px] rounded bg-rose-50 text-rose-700 text-[8px] font-bold border border-rose-200 leading-none">
                            UGD 24 Jam
                          </span>
                        )}
                      </div>

                      <Link
                        href={`/faskes/${faskes_terpilih.slug_faskes}`}
                        className="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-[#007E7A] transition line-clamp-1 block leading-snug"
                      >
                        {faskes_terpilih.nama_faskes}
                      </Link>

                      <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5 flex items-center gap-1">
                        <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {sedangModeRute && hasilRute
                            ? `${formatDurasiRute(hasilRute.durasiDetik)} • ${formatJarakRute(hasilRute.jarakMeter)} — ${faskes_terpilih.alamat_lengkap}`
                            : faskes_terpilih.alamat_lengkap}
                        </span>
                      </p>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pl-1">
              {sedangModeRute && googleMapsUrl ? (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-xl bg-[#007E7A] hover:bg-[#006663] text-white text-xs font-bold flex items-center gap-1 shadow-sm transition"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Arahkan</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => jalankanPencarianRute(faskes_terpilih)}
                  disabled={sedangHitungRute}
                  className="px-2.5 py-1.5 rounded-xl bg-[#007E7A] hover:bg-[#006663] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
                >
                  {sedangHitungRute ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Navigation className="w-3 h-3" />
                  )}
                  <span>{sedangHitungRute ? "Memuat..." : "Lihat Rute"}</span>
                </button>
              )}

              <Link
                href={`/faskes/${faskes_terpilih.slug_faskes}`}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 transition"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Detail</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  if (sedangModeRute) {
                    resetRute();
                  } else {
                    set_faskes_terpilih(null);
                  }
                }}
                title={sedangModeRute ? "Tutup rute & tampilkan semua faskes" : "Tutup"}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PetaInteraktifPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-[calc(100dvh-76px)] flex items-center justify-center bg-[#E8EEF2] text-xs font-semibold text-slate-500">
          Memuat peta interaktif...
        </div>
      }
    >
      <PetaInteraktifKonten />
    </Suspense>
  );
}
