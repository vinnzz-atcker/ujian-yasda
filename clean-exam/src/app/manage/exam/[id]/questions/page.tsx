"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2, Loader2, Save, Upload, Download, Edit } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Image as ImageIcon, X } from "lucide-react";
import { getExamQuestions, createQuestion, deleteQuestion, updateQuestion, bulkCreateQuestions, deleteAllQuestions, updateExamSettings, updateQuestionSettings } from "@/actions/dashboardActions";
import * as XLSX from "xlsx";
import { use } from "react";

// Helper untuk merender pecahan (1/2) dan pangkat (^2) secara matematis
const formatMathText = (text: string) => {
  if (!text || typeof text !== 'string') return text || "";
  // Character class for numbers and unicode superscripts (strictly no letters to prevent tindakan/kata)
  const charClass = "[0-9\u00B2\u00B3\u00B9\u2070-\u2079\u207B]+";
  const splitRegex = new RegExp(`(${charClass}\\s*\\/\\s*${charClass}|\\^[-]?\\w+)`, "g");
  const matchRegex = new RegExp(`^(${charClass})\\s*\\/\\s*(${charClass})$`);
  
  const parts = text.split(splitRegex);
  
  return parts.map((part, i) => {
    const fracMatch = part.match(matchRegex);
    if (fracMatch) {
      return (
        <span key={i} className="inline-flex flex-col items-center justify-center mx-1 font-semibold text-[0.85em]" style={{ verticalAlign: 'middle', lineHeight: 1.1 }}>
          <span className="border-b border-slate-700 pb-[1px] px-[2px]">{fracMatch[1]}</span>
          <span className="pt-[1px] px-[2px]">{fracMatch[2]}</span>
        </span>
      );
    }
    
    const supMatch = part.match(/^\^([-\w]+)$/);
    if (supMatch) {
      return <sup key={i} className="text-[0.75em]">{supMatch[1]}</sup>;
    }
    
    return part;
  });
};

export default function ManageQuestionsPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const examId = resolvedParams.id;
  
  const [exam, setExam] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  // Form states
  const [formMode, setFormMode] = useState<"SINGLE" | "STORY_GROUP">("SINGLE");
  const [qType, setQType] = useState("MULTIPLE_CHOICE");
  const [qPassage, setQPassage] = useState("");
  const [qText, setQText] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [essayReference, setEssayReference] = useState("");
  const [weightA, setWeightA] = useState(100);
  const [weightB, setWeightB] = useState(0);
  const [weightC, setWeightC] = useState(0);
  const [weightD, setWeightD] = useState(0);
  const [qImageUrl, setQImageUrl] = useState("");
  const [optAImg, setOptAImg] = useState("");
  const [optBImg, setOptBImg] = useState("");
  const [optCImg, setOptCImg] = useState("");
  const [optDImg, setOptDImg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const createEmptyStoryItem = () => ({
    type: "MULTIPLE_CHOICE",
    text: "",
    optionA: "",
    optionB: "",
    optionC: "",
    optionD: "",
    weightA: 100,
    weightB: 0,
    weightC: 0,
    weightD: 0,
    essayReference: "",
  });
  const [storyItems, setStoryItems] = useState<any[]>([createEmptyStoryItem(), createEmptyStoryItem()]);

  const updateStoryItem = (index: number, field: string, value: any) => {
    setStoryItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const handleSaveStoryGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qPassage.trim()) {
      alert("Teks Cerita / Wacana wajib diisi untuk Paket Soal Cerita!");
      return;
    }
    const validItems = storyItems.filter((item) => item.text.trim() !== "");
    if (validItems.length === 0) {
      alert("Isi minimal 1 pertanyaan di dalam cerita ini!");
      return;
    }
    for (let i = 0; i < validItems.length; i++) {
      const item = validItems[i];
      if (item.type === "MULTIPLE_CHOICE" && (!item.optionA || !item.optionB || !item.optionC || !item.optionD)) {
        alert(`Pertanyaan ke-${i + 1}: Semua opsi A, B, C, D harus diisi!`);
        return;
      }
      if (item.type === "ESSAY" && !item.essayReference?.trim()) {
        alert(`Pertanyaan ke-${i + 1}: Kunci Referensi Esai harus diisi!`);
        return;
      }
    }

    setIsSubmitting(true);
    const payload = validItems.map((item) => ({
      type: item.type,
      passage: qPassage.trim(),
      text: item.text.trim(),
      optionA: item.type === "MULTIPLE_CHOICE" ? item.optionA : "",
      optionB: item.type === "MULTIPLE_CHOICE" ? item.optionB : "",
      optionC: item.type === "MULTIPLE_CHOICE" ? item.optionC : "",
      optionD: item.type === "MULTIPLE_CHOICE" ? item.optionD : "",
      weightA: item.weightA || 0,
      weightB: item.weightB || 0,
      weightC: item.weightC || 0,
      weightD: item.weightD || 0,
      essayReference: item.type === "ESSAY" ? item.essayReference : "",
    }));

    const res = await bulkCreateQuestions(examId, payload);
    setIsSubmitting(false);
    if (res.success) {
      setQPassage("");
      setStoryItems([createEmptyStoryItem(), createEmptyStoryItem()]);
      await fetchExam(examId);
    } else {
      alert(res.error || "Gagal menyimpan paket soal cerita");
    }
  };

  useEffect(() => {
    fetchExam(examId);
  }, [examId]);

  const fetchExam = async (id: string) => {
    const res = await getExamQuestions(id);
    if (res.success && res.exam) {
      setExam(res.exam);
    }
    setLoading(false);
  };

  const compressImage = (file: File, callback: (base64: string) => void) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 800;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width);
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        callback(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: (val: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImage(file, setter);
  };


  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qText) {
      alert("Pertanyaan harus diisi!");
      return;
    }
    if (qType === "MULTIPLE_CHOICE" && (!optA || !optB || !optC || !optD)) {
      alert("Semua kolom opsi Pilihan Ganda harus diisi!");
      return;
    }
    setIsSubmitting(true);
    
    let res;
    if (editingId) {
      res = await updateQuestion(editingId, {
        type: qType,
        passage: qPassage || null,
        text: qText,
        imageUrl: qImageUrl || null,
        optionA: optA,
        optionAImg: optAImg || null,
        optionB: optB,
        optionBImg: optBImg || null,
        optionC: optC,
        optionCImg: optCImg || null,
        optionD: optD,
        optionDImg: optDImg || null,
        weightA: weightA,
        weightB: weightB,
        weightC: weightC,
        weightD: weightD,
        essayReference: qType === "ESSAY" ? essayReference : null
      });
    } else {
      res = await createQuestion({
        examId,
        type: qType,
        passage: qPassage || null,
        text: qText,
        imageUrl: qImageUrl || null,
        optionA: optA,
        optionAImg: optAImg || null,
        optionB: optB,
        optionBImg: optBImg || null,
        optionC: optC,
        optionCImg: optCImg || null,
        optionD: optD,
        optionDImg: optDImg || null,
        weightA: weightA,
        weightB: weightB,
        weightC: weightC,
        weightD: weightD,
        essayReference: qType === "ESSAY" ? essayReference : null
      });
    }

    if (res.success) {
      setQPassage(""); setQText(""); setOptA(""); setOptB(""); setOptC(""); setOptD(""); setEssayReference("");
      setQImageUrl(""); setOptAImg(""); setOptBImg(""); setOptCImg(""); setOptDImg("");
      setWeightA(100); setWeightB(0); setWeightC(0); setWeightD(0);
      setEditingId(null);
      setIsSubmitting(false);
      await fetchExam(examId);
      return;
    } else {
      alert(res.error || "Gagal menyimpan soal");
    }
    setIsSubmitting(false);
  };

  const handleEditClick = (q: any) => {
    setFormMode("SINGLE");
    setEditingId(q.id);
    setQType(q.type || "MULTIPLE_CHOICE");
    setQPassage(q.passage || "");
    setQText(q.text);
    setOptA(q.optionA || "");
    setOptB(q.optionB || "");
    setOptC(q.optionC || "");
    setOptD(q.optionD || "");
    setQImageUrl(q.imageUrl || "");
    setOptAImg(q.optionAImg || "");
    setOptBImg(q.optionBImg || "");
    setOptCImg(q.optionCImg || "");
    setOptDImg(q.optionDImg || "");
    setWeightA(q.weightA || 0);
    setWeightB(q.weightB || 0);
    setWeightC(q.weightC || 0);
    setWeightD(q.weightD || 0);
    setEssayReference(q.essayReference || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary" });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        const formattedQuestions = data.map((row: any) => {
          const getCol = (keys: string[]) => {
            for (const k of Object.keys(row)) {
              const cleanKey = k.trim().toLowerCase();
              if (keys.some((expected) => cleanKey === expected.toLowerCase())) {
                return row[k];
              }
            }
            return undefined;
          };

          const typeStr = (row["Tipe Soal"] || row["Tipe"] || "").toString().toUpperCase();
          const isEssay = typeStr === "ESAI" || typeStr === "ESSAY";
          const kunci = (row["Kunci Jawaban"] || row["Kunci"] || row["Jawaban Benar"] || row["Jawaban"] || "").toString().trim().toUpperCase();

          let wA = parseInt(row["Bobot A"]) || 0;
          let wB = parseInt(row["Bobot B"]) || 0;
          let wC = parseInt(row["Bobot C"]) || 0;
          let wD = parseInt(row["Bobot D"]) || 0;

          if (!isEssay && wA === 0 && wB === 0 && wC === 0 && wD === 0) {
            if (kunci === "B") wB = 100;
            else if (kunci === "C") wC = 100;
            else if (kunci === "D") wD = 100;
            else wA = 100; // default safe fallback
          }

          const rawPassage = getCol([
            "Teks Cerita / Wacana",
            "Teks Cerita/Wacana",
            "Teks Cerita",
            "Cerita",
            "Wacana",
            "Bacaan",
            "Passage",
            "Story"
          ]);

          return {
            type: isEssay ? "ESSAY" : "MULTIPLE_CHOICE",
            passage: rawPassage !== undefined ? String(rawPassage).trim() : "",
            text: (row["Pertanyaan"] || row["Soal"] || "").toString(),
            imageUrl: row["Gambar Soal (URL)"]?.toString() || null,
            optionA: (row["Opsi A"] || row["A"] || "").toString(),
            optionAImg: row["Gambar Opsi A (URL)"]?.toString() || null,
            optionB: (row["Opsi B"] || row["B"] || "").toString(),
            optionBImg: row["Gambar Opsi B (URL)"]?.toString() || null,
            optionC: (row["Opsi C"] || row["C"] || "").toString(),
            optionCImg: row["Gambar Opsi C (URL)"]?.toString() || null,
            optionD: (row["Opsi D"] || row["D"] || "").toString(),
            optionDImg: row["Gambar Opsi D (URL)"]?.toString() || null,
            weightA: wA,
            weightB: wB,
            weightC: wC,
            weightD: wD,
            essayReference: (row["Kunci Referensi Esai"] || row["Kunci Esai"] || row["Rubrik"] || "").toString() || "",
          };
        }).filter(q => q.text.trim() !== "");

        if (formattedQuestions.length === 0) {
          alert("Format file tidak valid atau data kosong.");
          return;
        }

        setIsSubmitting(true);
        const res = await bulkCreateQuestions(examId, formattedQuestions);
        if (res.success) {
          alert(`Berhasil mengimpor ${res.count} soal!`);
          await fetchExam(examId);
        } else {
          alert(res.error || "Gagal mengimpor soal");
        }
      } catch (err) {
        alert("Gagal membaca file Excel. Pastikan format sudah benar.");
      } finally {
        setIsSubmitting(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      { "Tipe Soal": "PG", "Teks Cerita / Wacana": "", "Pertanyaan": "Siapa penemu lampu bohlam?", "Gambar Soal (URL)": "", "Opsi A": "Thomas Edison", "Gambar Opsi A (URL)": "", "Opsi B": "Albert Einstein", "Gambar Opsi B (URL)": "", "Opsi C": "Isaac Newton", "Gambar Opsi C (URL)": "", "Opsi D": "Nikola Tesla", "Gambar Opsi D (URL)": "", "Bobot A": 100, "Bobot B": 0, "Bobot C": 0, "Bobot D": 0, "Kunci Referensi Esai": "" },
      { "Tipe Soal": "ESAI", "Teks Cerita / Wacana": "", "Pertanyaan": "Jelaskan proses terjadinya fotosintesis!", "Gambar Soal (URL)": "", "Opsi A": "", "Gambar Opsi A (URL)": "", "Opsi B": "", "Gambar Opsi B (URL)": "", "Opsi C": "", "Gambar Opsi C (URL)": "", "Opsi D": "", "Gambar Opsi D (URL)": "", "Bobot A": 100, "Bobot B": 0, "Bobot C": 0, "Bobot D": 0, "Kunci Referensi Esai": "Tumbuhan menggunakan sinar matahari, air, dan karbon dioksida untuk menghasilkan oksigen dan energi." }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template Soal");
    XLSX.writeFile(wb, "Template_Soal_SecureCBT.xlsx");
  };

  const handleDeleteQuestion = async (qId: string) => {
    if (!window.confirm("Hapus soal ini?")) return;
    if (exam && exam.questions) {
      setExam({ ...exam, questions: exam.questions.filter((q: any) => q.id !== qId) });
    }
    const res = await deleteQuestion(qId);
    if (!res.success) {
      alert(res.error || "Gagal menghapus soal");
      await fetchExam(examId);
    }
  };

  const handleDeleteAllQuestions = async () => {
    if (!window.confirm("Yakin ingin menghapus SEMUA soal pada ujian ini secara permanen?")) return;
    setIsSubmitting(true);
    if (exam) {
      setExam({ ...exam, questions: [] });
    }
    const res = await deleteAllQuestions(examId);
    if (!res.success) {
      alert(res.error || "Gagal menghapus semua soal");
      await fetchExam(examId);
    }
    setIsSubmitting(false);
  };

  const handleExportQuestions = () => {
    if (!exam || !exam.questions || exam.questions.length === 0) {
      alert("Tidak ada soal untuk diekspor.");
      return;
    }
    
    const dataToExport = exam.questions.map((q: any) => ({
      "Tipe Soal": q.type === "ESSAY" ? "ESAI" : "PG",
      "Teks Cerita / Wacana": q.passage || "",
      "Pertanyaan": q.text,
      "Gambar Soal (URL)": q.imageUrl || "",
      "Opsi A": q.optionA || "",
      "Gambar Opsi A (URL)": q.optionAImg || "",
      "Opsi B": q.optionB || "",
      "Gambar Opsi B (URL)": q.optionBImg || "",
      "Opsi C": q.optionC || "",
      "Gambar Opsi C (URL)": q.optionCImg || "",
      "Opsi D": q.optionD || "",
      "Gambar Opsi D (URL)": q.optionDImg || "",
      "Bobot A": q.weightA || 0,
      "Bobot B": q.weightB || 0,
      "Bobot C": q.weightC || 0,
      "Bobot D": q.weightD || 0,
      "Kunci Referensi Esai": q.essayReference || ""
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Soal Ujian");
    const safeTitle = exam.subject?.replace(/[^a-z0-9]/gi, '_') || 'ujian';
    XLSX.writeFile(wb, `Export_Soal_${safeTitle}.xlsx`);
  };

  const handleToggleSettings = async (field: "randomizeQuestions" | "randomizeOptions") => {
    if (!exam) return;
    
    const newRandomizeQuestions = field === "randomizeQuestions" ? !exam.randomizeQuestions : exam.randomizeQuestions;
    const newRandomizeOptions = field === "randomizeOptions" ? !exam.randomizeOptions : exam.randomizeOptions;
    
    // Optimistic UI update
    setExam({ ...exam, randomizeQuestions: newRandomizeQuestions, randomizeOptions: newRandomizeOptions });
    
    const res = await updateExamSettings(examId, newRandomizeQuestions, newRandomizeOptions);
    if (!res.success) {
      alert(res.error || "Gagal menyimpan pengaturan");
      await fetchExam(examId); // Revert on fail
    }
  };

  const handleToggleQuestionSettings = async (qId: string, currentShuffled: boolean, currentOptionsShuffled: boolean, field: "isShuffled" | "isOptionsShuffled") => {
    if (!exam || !exam.questions) return;
    
    const newShuffled = field === "isShuffled" ? !currentShuffled : currentShuffled;
    const newOptionsShuffled = field === "isOptionsShuffled" ? !currentOptionsShuffled : currentOptionsShuffled;
    
    // Optimistic Update
    const updatedQuestions = exam.questions.map((q: any) => 
      q.id === qId ? { ...q, isShuffled: newShuffled, isOptionsShuffled: newOptionsShuffled } : q
    );
    setExam({ ...exam, questions: updatedQuestions });
    
    const res = await updateQuestionSettings(qId, newShuffled, newOptionsShuffled);
    if (!res.success) {
      alert(res.error || "Gagal menyimpan pengaturan spesifik soal");
      await fetchExam(examId); // Revert
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-red-600 mb-2">Ujian Tidak Ditemukan</h2>
          <Button onClick={() => router.push("/")}>Kembali</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="w-full max-w-7xl mx-auto space-y-6">
        <header className="flex items-center gap-4 mb-8">
          <Button variant="secondary" onClick={() => router.push("/")} className="px-3 py-2 rounded-xl">
            <ArrowLeft className="w-5 h-5 mr-1" /> Kembali
          </Button>
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between w-full">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Kelola Soal</h1>
              <p className="text-slate-500 text-sm">{exam.examType} - {exam.subject} - Kelas {exam.targetClass}</p>
            </div>
            <div className="flex gap-2 mt-4 md:mt-0">
              <input type="file" accept=".xlsx, .xls" className="hidden" ref={fileInputRef} onChange={handleImportExcel} />
              <Button variant="secondary" onClick={handleDownloadTemplate} disabled={isSubmitting} className="shadow-sm bg-white">
                <Download className="w-4 h-4 mr-2" /> Template
              </Button>
              <Button variant="primary" onClick={() => fileInputRef.current?.click()} disabled={isSubmitting} className="shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white border-transparent">
                <Upload className="w-4 h-4 mr-2" /> Import Excel
              </Button>
            </div>
          </div>
        </header>

        <div className="bg-white border border-slate-200 p-4 rounded-xl mb-6 shadow-sm flex flex-col md:flex-row gap-6 md:items-center">
          <div>
            <h3 className="font-bold text-slate-800 text-sm mb-1">Pengaturan Acak Ujian</h3>
            <p className="text-slate-500 text-xs">Atur perilaku pengacakan untuk mencegah kecurangan. Matikan acak soal jika terdapat soal cerita/urutan.</p>
          </div>
          <div className="flex gap-4 items-center">
            <label className="flex items-center gap-2 cursor-pointer">
              <div className="relative">
                <input type="checkbox" className="sr-only" checked={exam.randomizeQuestions} onChange={() => handleToggleSettings('randomizeQuestions')} />
                <div className={`block w-10 h-6 rounded-full transition-colors ${exam.randomizeQuestions ? 'bg-blue-600' : 'bg-slate-300'}`}></div>
                <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${exam.randomizeQuestions ? 'transform translate-x-4' : ''}`}></div>
              </div>
              <span className="text-sm font-medium text-slate-700">Acak Nomor Soal</span>
            </label>
            
            <label className="flex items-center gap-2 cursor-pointer">
              <div className="relative">
                <input type="checkbox" className="sr-only" checked={exam.randomizeOptions} onChange={() => handleToggleSettings('randomizeOptions')} />
                <div className={`block w-10 h-6 rounded-full transition-colors ${exam.randomizeOptions ? 'bg-blue-600' : 'bg-slate-300'}`}></div>
                <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${exam.randomizeOptions ? 'transform translate-x-4' : ''}`}></div>
              </div>
              <span className="text-sm font-medium text-slate-700">Acak Opsi (A,B,C,D)</span>
            </label>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl mb-6 shadow-sm">
          <h3 className="font-bold text-amber-800 flex items-center gap-2 mb-1">
            ⚠️ Informasi Penting
          </h3>
          <p className="text-amber-700 text-sm leading-relaxed">
            Bobot nilai untuk soal <strong>Pilihan Ganda (PG)</strong> akan dikalkulasi secara pasti sesuai angka. Untuk soal <strong>Esai</strong>, jawaban murid akan <strong>diperiksa otomatis oleh AI Gemini</strong>. AI akan menilai kedekatan jawaban murid dengan <strong>Kunci Referensi Esai</strong> yang Anda buat, dan memberikan skor (0-100) serta alasannya. Anda tetap bisa mengubah (override) nilai akhir esai jika dirasa kurang pas.
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h2 className="font-bold text-lg text-slate-800 flex items-center gap-2">
              <Save className="w-5 h-5 text-blue-600" /> {editingId ? "Edit Soal" : "Tambah Soal Baru"}
            </h2>
            {!editingId ? (
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFormMode("SINGLE")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    formMode === "SINGLE" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Soal Satuan
                </button>
                <button
                  type="button"
                  onClick={() => setFormMode("STORY_GROUP")}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    formMode === "STORY_GROUP" ? "bg-amber-500 text-white shadow-sm" : "text-amber-800 hover:bg-amber-100/70"
                  }`}
                >
                  Paket Soal Cerita (1 Cerita, Multi Soal)
                </button>
              </div>
            ) : (
              <Button variant="secondary" type="button" className="px-3 py-1.5 text-sm" onClick={() => {
                setEditingId(null); setQPassage(""); setQText(""); setOptA(""); setOptB(""); setOptC(""); setOptD(""); setEssayReference("");
                setWeightA(100); setWeightB(0); setWeightC(0); setWeightD(0);
              }}>Batal Edit</Button>
            )}
          </div>

          {formMode === "STORY_GROUP" && !editingId ? (
            <form onSubmit={handleSaveStoryGroup} className="space-y-5">
              <div>
                <label className="text-sm font-semibold text-slate-700 block mb-1.5">
                  Teks Cerita / Wacana (Untuk Semua Soal di Bawah)
                </label>
                <textarea
                  value={qPassage}
                  onChange={(e) => setQPassage(e.target.value)}
                  required
                  placeholder="Tempel teks cerita / bacaan di sini (mis. The Legend of Malin Kundang untuk soal no 1-5)..."
                  className="w-full min-h-[140px] px-3 py-2.5 border border-amber-300 rounded-xl text-sm bg-amber-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400 leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <h3 className="font-bold text-slate-800 text-sm">
                  Daftar Pertanyaan untuk Cerita Ini ({storyItems.length} Soal)
                </h3>
                <div className="flex items-center gap-2">
                  {storyItems.length < 5 && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const needed = 5 - storyItems.length;
                        setStoryItems((prev) => [...prev, ...Array.from({ length: needed }, () => createEmptyStoryItem())]);
                      }}
                      className="text-xs px-3 py-1.5 bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                    >
                      Set 5 Soal
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setStoryItems((prev) => [...prev, createEmptyStoryItem()])}
                    className="text-xs px-3 py-1.5"
                  >
                    + Tambah Pertanyaan
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {storyItems.map((item, idx) => (
                  <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-blue-700">Pertanyaan #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        <select
                          className="h-8 px-2.5 border border-slate-300 rounded-lg text-xs bg-white"
                          value={item.type}
                          onChange={(e) => updateStoryItem(idx, "type", e.target.value)}
                        >
                          <option value="MULTIPLE_CHOICE">Pilihan Ganda</option>
                          <option value="ESSAY">Esai</option>
                        </select>
                        {storyItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setStoryItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-xs text-red-500 hover:text-red-700 font-semibold px-2 py-1"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>

                    <Input
                      value={item.text}
                      onChange={(e) => updateStoryItem(idx, "text", e.target.value)}
                      required
                      placeholder={`Ketik pertanyaan ke-${idx + 1}...`}
                      className="bg-white"
                    />

                    {item.type === "MULTIPLE_CHOICE" ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {(["A", "B", "C", "D"] as const).map((opt) => (
                          <div key={opt} className="flex gap-2 items-center">
                            <Input
                              value={item[`option${opt}`]}
                              onChange={(e) => updateStoryItem(idx, `option${opt}`, e.target.value)}
                              required
                              placeholder={`Opsi ${opt}`}
                              className="bg-white"
                            />
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              value={item[`weight${opt}`]}
                              onChange={(e) => updateStoryItem(idx, `weight${opt}`, parseInt(e.target.value) || 0)}
                              required
                              className="w-20 text-center font-bold bg-white"
                              title={`Bobot ${opt}`}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <textarea
                          value={item.essayReference}
                          onChange={(e) => updateStoryItem(idx, "essayReference", e.target.value)}
                          required
                          placeholder="Kunci Referensi Esai (untuk AI)..."
                          className="w-full min-h-[70px] px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                        />
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-600 font-medium">Bobot Esai:</span>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            value={item.weightA}
                            onChange={(e) => updateStoryItem(idx, "weightA", parseInt(e.target.value) || 0)}
                            className="w-20 text-center font-bold bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={isSubmitting} variant="primary" className="shadow-md shadow-blue-600/20 px-8">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : `Simpan Paket Cerita (${storyItems.length} Soal)`}
                </Button>
              </div>
            </form>
          ) : (
          <form onSubmit={handleAddQuestion}>
          <div className="space-y-5">
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Tipe Soal</label>
              <select className="w-full h-11 px-3 border border-slate-300 rounded-lg text-sm bg-slate-50 focus:bg-white" value={qType} onChange={(e) => setQType(e.target.value)}>
                <option value="MULTIPLE_CHOICE">Pilihan Ganda</option>
                <option value="ESSAY">Esai / Uraian</option>
              </select>
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Teks Cerita / Wacana <span className="text-xs font-normal text-slate-400">(Opsional, untuk soal bacaan/cerita)</span>
                </label>
                {(() => {
                  const passages = Array.from(
                    new Set(
                      (exam?.questions || [])
                        .map((q: any) => (q.passage || "").trim())
                        .filter((p: string) => p !== "")
                    )
                  ) as string[];
                  if (passages.length === 0) return null;
                  return (
                    <div className="flex items-center gap-2">
                      {passages.length === 1 ? (
                        <button
                          type="button"
                          onClick={() => setQPassage(passages[0])}
                          className="text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          + Pakai Cerita Sebelumnya
                        </button>
                      ) : (
                        <select
                          className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) setQPassage(e.target.value);
                          }}
                        >
                          <option value="">+ Salin dari cerita yang sudah ada...</option>
                          {passages.map((p, i) => (
                            <option key={i} value={p}>
                              Cerita {i + 1}: {p.slice(0, 50).replace(/\s+/g, " ")}...
                            </option>
                          ))}
                        </select>
                      )}
                      {qPassage && (
                        <button
                          type="button"
                          onClick={() => setQPassage("")}
                          className="text-xs text-slate-500 hover:text-red-600"
                        >
                          Kosongkan
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              <textarea
                value={qPassage}
                onChange={(e) => setQPassage(e.target.value)}
                placeholder="Tempel teks cerita / bacaan di sini (mis. *The Legend of Malin Kundang* untuk no 1-5). Kosongkan jika soal tidak memakai cerita."
                className="w-full min-h-[110px] px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-amber-50/30 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400 leading-relaxed"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Pertanyaan</label>
              <div className="flex flex-col gap-2">
                <Input value={qText} onChange={(e) => setQText(e.target.value)} required placeholder="Ketik pertanyaan di sini..." />
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 border border-slate-300 transition-colors">
                    <ImageIcon className="w-4 h-4" /> {qImageUrl ? "Ganti Gambar Soal" : "Tambah Gambar Soal"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setQImageUrl)} />
                  </label>
                  {qImageUrl && (
                    <div className="relative group">
                      <img src={qImageUrl} alt="Preview Soal" className="h-10 w-auto rounded border border-slate-300 object-cover" />
                      <button type="button" onClick={() => setQImageUrl("")} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"><X className="w-3 h-3"/></button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            {qType === "MULTIPLE_CHOICE" && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Opsi A</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <Input value={optA} onChange={(e) => setOptA(e.target.value)} required={!optAImg} placeholder="Teks opsi A" />
                        <Input type="number" min="0" max="100" value={weightA} onChange={(e) => setWeightA(parseInt(e.target.value)||0)} required className="w-24 text-center font-bold" placeholder="100" />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer text-slate-600 hover:text-blue-600 text-xs flex items-center gap-1 font-medium bg-slate-50 px-2 py-1 rounded border border-slate-200">
                          <ImageIcon className="w-3 h-3" /> {optAImg ? "Ganti Gambar" : "Gambar Opsi A"}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOptAImg)} />
                        </label>
                        {optAImg && (
                          <div className="relative group">
                            <img src={optAImg} alt="Preview A" className="h-8 w-auto rounded border border-slate-300 object-cover" />
                            <button type="button" onClick={() => setOptAImg("")} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5"><X className="w-2 h-2"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Opsi B</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <Input value={optB} onChange={(e) => setOptB(e.target.value)} required={!optBImg} placeholder="Teks opsi B" />
                        <Input type="number" min="0" max="100" value={weightB} onChange={(e) => setWeightB(parseInt(e.target.value)||0)} required className="w-24 text-center font-bold" placeholder="0" />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer text-slate-600 hover:text-blue-600 text-xs flex items-center gap-1 font-medium bg-slate-50 px-2 py-1 rounded border border-slate-200">
                          <ImageIcon className="w-3 h-3" /> {optBImg ? "Ganti Gambar" : "Gambar Opsi B"}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOptBImg)} />
                        </label>
                        {optBImg && (
                          <div className="relative group">
                            <img src={optBImg} alt="Preview B" className="h-8 w-auto rounded border border-slate-300 object-cover" />
                            <button type="button" onClick={() => setOptBImg("")} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5"><X className="w-2 h-2"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Opsi C</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <Input value={optC} onChange={(e) => setOptC(e.target.value)} required={!optCImg} placeholder="Teks opsi C" />
                        <Input type="number" min="0" max="100" value={weightC} onChange={(e) => setWeightC(parseInt(e.target.value)||0)} required className="w-24 text-center font-bold" placeholder="0" />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer text-slate-600 hover:text-blue-600 text-xs flex items-center gap-1 font-medium bg-slate-50 px-2 py-1 rounded border border-slate-200">
                          <ImageIcon className="w-3 h-3" /> {optCImg ? "Ganti Gambar" : "Gambar Opsi C"}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOptCImg)} />
                        </label>
                        {optCImg && (
                          <div className="relative group">
                            <img src={optCImg} alt="Preview C" className="h-8 w-auto rounded border border-slate-300 object-cover" />
                            <button type="button" onClick={() => setOptCImg("")} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5"><X className="w-2 h-2"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Opsi D</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <Input value={optD} onChange={(e) => setOptD(e.target.value)} required={!optDImg} placeholder="Teks opsi D" />
                        <Input type="number" min="0" max="100" value={weightD} onChange={(e) => setWeightD(parseInt(e.target.value)||0)} required className="w-24 text-center font-bold" placeholder="0" />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer text-slate-600 hover:text-blue-600 text-xs flex items-center gap-1 font-medium bg-slate-50 px-2 py-1 rounded border border-slate-200">
                          <ImageIcon className="w-3 h-3" /> {optDImg ? "Ganti Gambar" : "Gambar Opsi D"}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, setOptDImg)} />
                        </label>
                        {optDImg && (
                          <div className="relative group">
                            <img src={optDImg} alt="Preview D" className="h-8 w-auto rounded border border-slate-300 object-cover" />
                            <button type="button" onClick={() => setOptDImg("")} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5"><X className="w-2 h-2"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {qType === "ESSAY" && (
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Kunci Referensi Esai (Rubrik Penilaian AI)</label>
                <textarea
                  value={essayReference}
                  onChange={(e) => setEssayReference(e.target.value)}
                  required
                  placeholder="Contoh: Jawaban harus menyebutkan proses fotosintesis mengubah air dan karbon dioksida menjadi glukosa dan oksigen dengan bantuan cahaya matahari."
                  className="w-full min-h-[100px] px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Kunci ini akan digunakan oleh **AI Gemini** untuk mencocokkan jawaban siswa. Semakin detail, semakin presisi AI menilainya.
                </p>
                
                <div className="mt-4">
                  <label className="text-sm font-medium text-slate-700 block mb-1">Bobot Maksimal Esai (Maks: 100)</label>
                  <Input type="number" min="0" max="100" value={weightA} onChange={(e) => setWeightA(parseInt(e.target.value)||0)} required className="w-24 text-center font-bold" />
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={isSubmitting} variant="primary" className="shadow-md shadow-blue-600/20 px-8">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : (editingId ? "Perbarui Soal" : "Simpan Soal")}
              </Button>
            </div>
          </div>
          </form>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex justify-between items-center mt-8 mb-4">
            <h3 className="font-bold text-slate-800 text-lg">Daftar Soal ({exam.questions?.length || 0})</h3>
            {exam.questions && exam.questions.length > 0 && (
              <div className="flex gap-2">
                <Button variant="secondary" onClick={handleExportQuestions} className="text-emerald-700 hover:bg-emerald-50 border-emerald-200">
                  <Download className="w-4 h-4 mr-2" /> Export Soal
                </Button>
                <Button variant="secondary" onClick={handleDeleteAllQuestions} disabled={isSubmitting} className="text-red-600 hover:bg-red-50 hover:text-red-700 bg-red-50/50 border-red-200">
                  Hapus Semua Soal
                </Button>
              </div>
            )}
          </div>
          {exam.questions && exam.questions.length > 0 ? (
            (() => {
              // Kelompokkan soal yang memiliki teks cerita/passage yang sama agar cerita tampil 1 kali untuk seluruh soalnya
              const blocks: Array<{ passage: string; items: Array<{ q: any; idx: number }> }> = [];
              const passageMap = new Map<string, number>();

              exam.questions.forEach((q: any, idx: number) => {
                const pKey = (q.passage || "").trim();
                if (pKey) {
                  if (passageMap.has(pKey)) {
                    blocks[passageMap.get(pKey)!].items.push({ q, idx });
                  } else {
                    passageMap.set(pKey, blocks.length);
                    blocks.push({ passage: pKey, items: [{ q, idx }] });
                  }
                } else {
                  blocks.push({ passage: "", items: [{ q, idx }] });
                }
              });

              const renderQuestionItem = (q: any, idx: number, isNested: boolean) => (
                <div
                  key={q.id}
                  className={
                    isNested
                      ? "p-5 border border-slate-200/80 rounded-xl flex flex-col md:flex-row justify-between items-start gap-4 bg-slate-50/50"
                      : "p-6 border border-slate-200 rounded-2xl flex flex-col md:flex-row justify-between items-start gap-4 bg-white shadow-sm hover:shadow-md transition-shadow"
                  }
                >
                  <div className="flex-1">
                    <p className="font-medium text-slate-900 mb-4 text-lg leading-relaxed whitespace-pre-wrap">
                      <span className="text-blue-600 font-bold mr-2">{idx + 1}.</span>
                      <span className="text-xs bg-slate-100 text-slate-500 px-2 py-1 rounded font-bold mr-2">{q.type === "ESSAY" ? "ESAI" : "PG"}</span>
                      {formatMathText(q.text)}
                    </p>
                    {q.imageUrl && (
                      <div className="mb-4">
                        <img src={q.imageUrl} alt={`Soal ${idx + 1}`} className="max-h-64 rounded-lg border border-slate-200 shadow-sm object-contain" />
                      </div>
                    )}

                    {/* Question Level Controls */}
                    <div className="flex gap-4 mb-4 mt-2">
                      <label className="flex items-center gap-2 cursor-pointer text-xs">
                        <input type="checkbox" checked={q.isShuffled !== false} onChange={() => handleToggleQuestionSettings(q.id, q.isShuffled !== false, q.isOptionsShuffled !== false, 'isShuffled')} className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500" />
                        <span className="font-medium text-slate-700">Acak Nomor Ini</span>
                      </label>
                      {q.type !== "ESSAY" && (
                        <label className="flex items-center gap-2 cursor-pointer text-xs">
                          <input type="checkbox" checked={q.isOptionsShuffled !== false} onChange={() => handleToggleQuestionSettings(q.id, q.isShuffled !== false, q.isOptionsShuffled !== false, 'isOptionsShuffled')} className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500" />
                          <span className="font-medium text-slate-700">Acak Opsi (A,B,C,D) Ini</span>
                        </label>
                      )}
                    </div>

                    {q.type !== "ESSAY" && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 text-sm text-slate-600">
                        <div className="px-3 py-2 flex flex-col gap-2">
                          <div className="flex justify-between"><span>A. {formatMathText(q.optionA)}</span> <span className="font-bold text-blue-600">Bobot: {q.weightA}%</span></div>
                          {q.optionAImg && <img src={q.optionAImg} alt="Opsi A" className="max-h-32 rounded border border-slate-200 object-contain" />}
                        </div>
                        <div className="px-3 py-2 flex flex-col gap-2">
                          <div className="flex justify-between"><span>B. {formatMathText(q.optionB)}</span> <span className="font-bold text-blue-600">Bobot: {q.weightB}%</span></div>
                          {q.optionBImg && <img src={q.optionBImg} alt="Opsi B" className="max-h-32 rounded border border-slate-200 object-contain" />}
                        </div>
                        <div className="px-3 py-2 flex flex-col gap-2">
                          <div className="flex justify-between"><span>C. {formatMathText(q.optionC)}</span> <span className="font-bold text-blue-600">Bobot: {q.weightC}%</span></div>
                          {q.optionCImg && <img src={q.optionCImg} alt="Opsi C" className="max-h-32 rounded border border-slate-200 object-contain" />}
                        </div>
                        <div className="px-3 py-2 flex flex-col gap-2">
                          <div className="flex justify-between"><span>D. {formatMathText(q.optionD)}</span> <span className="font-bold text-blue-600">Bobot: {q.weightD}%</span></div>
                          {q.optionDImg && <img src={q.optionDImg} alt="Opsi D" className="max-h-32 rounded border border-slate-200 object-contain" />}
                        </div>
                      </div>
                    )}
                    {q.type === "ESSAY" && q.essayReference && (
                      <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm">
                        <p className="font-bold text-slate-700 mb-1">Kunci Referensi (AI Rubric):</p>
                        <p className="text-slate-600">{formatMathText(q.essayReference)}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 self-end md:self-start shrink-0">
                    <button onClick={() => handleEditClick(q)} disabled={isSubmitting} className="text-blue-600 hover:bg-blue-50 p-2.5 rounded-xl transition-colors border border-transparent hover:border-blue-100">
                      <Edit className="w-5 h-5" />
                    </button>
                    <button onClick={() => handleDeleteQuestion(q.id)} disabled={isSubmitting} className="text-red-500 hover:bg-red-50 p-2.5 rounded-xl transition-colors border border-transparent hover:border-red-100">
                      {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Trash2 className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              );

              return blocks.map((block, bIdx) => {
                if (!block.passage) {
                  return renderQuestionItem(block.items[0].q, block.items[0].idx, false);
                }
                const numbers = block.items.map((it) => it.idx + 1);
                const rangeLabel = numbers.length > 1
                  ? `Soal No. ${numbers[0]} - ${numbers[numbers.length - 1]} (${numbers.length} Soal)`
                  : `Soal No. ${numbers[0]}`;
                return (
                  <div key={`story-${bIdx}`} className="p-6 border-2 border-amber-200/90 rounded-2xl bg-white shadow-sm space-y-4">
                    <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          Teks Cerita / Wacana
                        </span>
                        <span className="text-xs font-bold bg-amber-200/70 text-amber-900 px-2.5 py-0.5 rounded-full">
                          {rangeLabel}
                        </span>
                      </div>
                      {formatMathText(block.passage)}
                    </div>
                    <div className="space-y-3">
                      {block.items.map(({ q, idx }) => renderQuestionItem(q, idx, true))}
                    </div>
                  </div>
                );
              });
            })()
          ) : (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300">
              <p className="text-slate-500 font-medium">Belum ada soal untuk ujian ini.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
