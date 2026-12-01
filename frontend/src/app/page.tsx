"use client";

import React, { useState, useEffect } from "react";
import { Sidebar } from "@/components/Sidebar";
import { PatientCard } from "@/components/PatientCard";
import { DocumentFolders } from "@/components/DocumentFolders";
import { LabCharts } from "@/components/LabCharts";
import { ChatView } from "@/components/ChatView";
import { PreventCalculatorView } from "@/components/PreventCalculatorView";
import { NutritionView } from "@/components/NutritionView";
import { LifestyleView } from "@/components/LifestyleView";
import { SettingsModal } from "@/components/SettingsModal";
import { AdminMonitorModal } from "@/components/AdminMonitorModal";
import { OnboardingGuide } from "@/components/OnboardingGuide";
import { AuthView } from "@/components/AuthView";
import { Patient, ChatSession, api } from "@/lib/api";
import { User, UserPlus, X, Sparkles, Loader2, Trash2, AlertTriangle, HelpCircle, Shield, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";

export default function Home() {
  const { language, setLanguage, t } = useLanguage();
  const { user, isLoading: isAuthLoading, isImpersonating, impersonatedByEmail, exitImpersonation, logout } = useAuth();
  const [isExitingImpersonation, setIsExitingImpersonation] = useState(false);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [activePatient, setActivePatient] = useState<Patient | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>("chat"); // chat, profile, folders, labs, prevent
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAdminMonitorOpen, setIsAdminMonitorOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isNewPatientModalOpen, setIsNewPatientModalOpen] = useState(false);
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);
  const [patientToDelete, setPatientToDelete] = useState<Patient | null>(null);
  const [isDeletingPatient, setIsDeletingPatient] = useState(false);
  const [isLocalOnline, setIsLocalOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [prefillChatQuery, setPrefillChatQuery] = useState<string>("");
  const [autoSendChatQuery, setAutoSendChatQuery] = useState<string>("");

  // New patient modal state
  const [newPatientData, setNewPatientData] = useState<Partial<Patient>>({
    full_name: "",
    age: undefined,
    gender: "male",
    height: undefined,
    weight: undefined,
    blood_type: "",
    allergies: "",
    chronic_diseases: "",
    current_medications: "",
    notes: ""
  });

  const checkLocalStatus = async () => {
    try {
      const res = await api.checkLocalServers();
      setIsLocalOnline(res.lmstudio?.online || res.ollama?.online || false);
    } catch {
      setIsLocalOnline(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const patList = await api.getPatients();
      setPatients(patList);

      let currentP = activePatient;
      if (!currentP && patList.length > 0) {
        currentP = patList[0];
        setActivePatient(currentP);
      }

      if (currentP) {
        await loadSessionsForPatient(currentP.id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadSessionsForPatient = async (patientId: number) => {
    try {
      const sessions = await api.getChatSessions(patientId);
      setChatSessions(sessions);
      if (sessions.length > 0) {
        setActiveSessionId(sessions[0].id);
      } else {
        // Automatically create a default session for seamless start
        const newSession = await api.createChatSession(patientId, {
          title: "Первичная консультация",
          model_id: isLocalOnline ? "lmstudio-auto" : "demo-doctor",
          provider: isLocalOnline ? "lmstudio" : "demo"
        });
        setChatSessions([newSession]);
        setActiveSessionId(newSession.id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const todayKey = `mydoc_visit_logged_${new Date().toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(todayKey)) {
        sessionStorage.setItem(todayKey, "1");
        api.trackVisit();
      }
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setPatients([]);
      setActivePatient(null);
      setChatSessions([]);
      setActiveSessionId(null);
      setIsSettingsOpen(false);
      setIsAdminMonitorOpen(false);
      setIsGuideOpen(false);
      setLoading(false);
      return;
    }

    // Load fresh data for the authenticated user
    setActivePatient(null);
    setChatSessions([]);
    setActiveSessionId(null);
    const loadForUser = async () => {
      try {
        setLoading(true);
        const patList = await api.getPatients();
        setPatients(patList);
        if (patList.length > 0) {
          setActivePatient(patList[0]);
          await loadSessionsForPatient(patList[0].id);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadForUser();
    checkLocalStatus();
    const interval = setInterval(checkLocalStatus, 15000);
    return () => clearInterval(interval);
  }, [user?.id]);

  // Background cache warm-up so switching tabs (Folders, Labs, PREVENT) is instant
  useEffect(() => {
    if (!activePatient?.id) return;
    const pid = activePatient.id;
    Promise.allSettled([
      api.getFolders(pid),
      api.getDocuments(pid),
      api.getLabMetrics(pid),
      api.getPreventParams(pid),
    ]);
  }, [activePatient?.id]);

  const handleSelectPatient = async (p: Patient) => {
    setActivePatient(p);
    await loadSessionsForPatient(p.id);
  };

  const handleCreateNewChat = async () => {
    if (!activePatient) return;
    try {
      const prefix = language === "ru" ? "Консультация " : "Consultation ";
      const newSession = await api.createChatSession(activePatient.id, {
        title: prefix + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        model_id: isLocalOnline ? "lmstudio-auto" : "demo-doctor",
        provider: isLocalOnline ? "lmstudio" : "demo"
      });
      setChatSessions([newSession, ...chatSessions]);
      setActiveSessionId(newSession.id);
      setActiveTab("chat");
    } catch (err) {
      alert("Ошибка создания диалога: " + err);
    }
  };

  const handleStartNewChatWithQuery = async (query: string, title?: string, autoSend: boolean = false) => {
    if (!activePatient) return;
    try {
      const defaultTitle = (language === "ru" ? "Консультация " : "Consultation ") + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const sessionTitle = title || defaultTitle;
      
      const defaultModelId = activeSession?.model_id || (isLocalOnline ? "lmstudio-auto" : "demo-doctor");
      const defaultProvider = activeSession?.provider || (isLocalOnline ? "lmstudio" : "demo");

      const newSession = await api.createChatSession(activePatient.id, {
        title: sessionTitle,
        model_id: defaultModelId,
        provider: defaultProvider
      });
      setChatSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(newSession.id);
      setActiveTab("chat");
      if (autoSend) {
        setAutoSendChatQuery(query);
      } else {
        setPrefillChatQuery(query);
      }
    } catch (err) {
      alert((language === "ru" ? "Ошибка создания диалога: " : "Error creating consultation: ") + err);
    }
  };

  const handleDeleteSession = async (sessionId: number) => {
    if (!confirm("Удалить этот диалог?")) return;
    try {
      await api.deleteChatSession(sessionId);
      const remaining = chatSessions.filter((s) => s.id !== sessionId);
      setChatSessions(remaining);
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining.length > 0 ? remaining[0].id : null);
      }
    } catch (err) {
      alert("Ошибка удаления диалога: " + err);
    }
  };

  const handleCloseGuide = () => {
    setIsGuideOpen(false);
    if (typeof window !== "undefined" && user?.id) {
      localStorage.setItem(`mydoc_onboarding_seen_${user.id}`, "1");
    }
  };

  const handleCreatePatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatientData.full_name || isCreatingPatient) return;
    const wasFirstPatient = patients.length === 0;
    setIsCreatingPatient(true);
    try {
      const created = await api.createPatient(newPatientData);
      setPatients([created, ...patients]);
      setActivePatient(created);
      setIsNewPatientModalOpen(false);
      setNewPatientData({ full_name: "", gender: "male" });
      await loadSessionsForPatient(created.id);
      setActiveTab("chat");

      // Show interactive onboarding tour ONCE right after a new user creates their first patient
      if (wasFirstPatient && typeof window !== "undefined" && user?.id) {
        const seenKey = `mydoc_onboarding_seen_${user.id}`;
        if (!localStorage.getItem(seenKey)) {
          setIsGuideOpen(true);
        }
      }
    } catch (err) {
      alert("Ошибка создания пациента: " + err);
    } finally {
      setIsCreatingPatient(false);
    }
  };

  const handleConfirmDeletePatient = async () => {
    if (!patientToDelete) return;
    setIsDeletingPatient(true);
    try {
      await api.deletePatient(patientToDelete.id);
      const remaining = patients.filter((p) => p.id !== patientToDelete.id);
      setPatients(remaining);

      if (activePatient?.id === patientToDelete.id) {
        if (remaining.length > 0) {
          setActivePatient(remaining[0]);
          await loadSessionsForPatient(remaining[0].id);
        } else {
          setActivePatient(null);
          setChatSessions([]);
          setActiveSessionId(null);
        }
      }
      setPatientToDelete(null);
    } catch (err) {
      alert("Ошибка удаления пациента: " + err);
    } finally {
      setIsDeletingPatient(false);
    }
  };

  const activeSession = chatSessions.find((s) => s.id === activeSessionId) || null;

  if (isAuthLoading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <Loader2 className="w-8 h-8 text-zinc-400 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  return (
    <div className="flex h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden transition-colors duration-150">
      {/* Left Sidebar */}
      <Sidebar
        patients={patients}
        activePatient={activePatient}
        onSelectPatient={handleSelectPatient}
        onOpenNewPatientModal={() => setIsNewPatientModalOpen(true)}
        chatSessions={chatSessions}
        activeSessionId={activeSessionId}
        onSelectSession={setActiveSessionId}
        onNewChat={handleCreateNewChat}
        onDeleteSession={handleDeleteSession}
        onOpenSettings={() => setIsSettingsOpen(true)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isLocalOnline={isLocalOnline}
        onDeletePatient={(p) => setPatientToDelete(p)}
        user={user}
        onLogout={logout}
        onOpenAdminMonitor={() => setIsAdminMonitorOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-zinc-50 dark:bg-zinc-950">
        {/* Admin Impersonation Banner */}
        {isImpersonating && user && (
          <div className="bg-amber-500/15 dark:bg-amber-500/20 border-b border-amber-500/40 px-4 py-2 flex items-center justify-between gap-3 shrink-0 z-40">
            <div className="flex items-center gap-2 text-xs text-amber-950 dark:text-amber-200 min-w-0">
              <Shield className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">
                {language === "ru" ? (
                  <>
                    Режим просмотра аккаунта: <strong className="font-bold">{user.email}</strong>
                    {impersonatedByEmail ? <span className="opacity-75"> (админ: {impersonatedByEmail})</span> : null}
                  </>
                ) : (
                  <>
                    Inspecting user account: <strong className="font-bold">{user.email}</strong>
                    {impersonatedByEmail ? <span className="opacity-75"> (admin: {impersonatedByEmail})</span> : null}
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              disabled={isExitingImpersonation}
              onClick={async () => {
                setIsExitingImpersonation(true);
                try {
                  await exitImpersonation();
                } finally {
                  setIsExitingImpersonation(false);
                }
              }}
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              {isExitingImpersonation ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowLeft className="w-3.5 h-3.5" />
              )}
              <span>{language === "ru" ? "Вернуться в аккаунт админа" : "Return to Admin"}</span>
            </button>
          </div>
        )}

        {/* Top Navigation & Language Header Bar */}
        <header className="h-12 border-b border-zinc-300 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/80 backdrop-blur-md px-6 flex items-center justify-between shrink-0 z-30 shadow-2xs">
          <div className="flex items-center gap-2.5 text-xs">
            {activePatient ? (
              <>
                <div className="flex items-center gap-1.5 font-bold text-zinc-950 dark:text-zinc-100">
                  <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{activePatient.full_name}</span>
                </div>
                <span className="text-zinc-400 dark:text-zinc-600">•</span>
                <span className="text-zinc-600 dark:text-zinc-400 font-semibold">
                  {t.sidebar.tabs[activeTab as keyof typeof t.sidebar.tabs] || activeTab}
                </span>
              </>
            ) : (
              <span className="text-zinc-500 dark:text-zinc-500 font-semibold">MyDoc Clinical AI</span>
            )}
          </div>

          {/* Top-Right Help Guide Button & Language Switcher */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              title={language === "ru" ? "Интерактивный гайд по функциям" : "Interactive Feature Guide"}
              className="w-8 h-8 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition shadow-2xs"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <div className="flex items-center bg-zinc-200/80 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700/80 rounded-xl p-0.5 shadow-2xs">
              <button
                onClick={() => setLanguage("ru")}
                title="Русский язык"
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  language === "ru"
                    ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-xs border border-zinc-300/60 dark:border-zinc-700"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                RU
              </button>
              <button
                onClick={() => setLanguage("en")}
                title="English language"
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  language === "en"
                    ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-xs border border-zinc-300/60 dark:border-zinc-700"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </header>

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-zinc-400 animate-spin" />
          </div>
        ) : !activePatient ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-20 h-20 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 mb-4 shadow-xl">
              <Sparkles className="w-10 h-10" />
            </div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mb-2">{t.welcome.title}</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mb-6">
              {t.welcome.subtitle}
            </p>
            <button
              onClick={() => setIsNewPatientModalOpen(true)}
              className="px-6 py-3 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-semibold rounded-2xl flex items-center gap-2 shadow-lg transition"
            >
              <UserPlus className="w-5 h-5" />
              {t.welcome.createPatientBtn}
            </button>
          </div>
        ) : (
          <div className={activeTab === "chat" ? "flex-1 flex h-full overflow-hidden" : "flex-1 p-6 overflow-y-auto"}>
            {activeTab === "chat" && activeSession && (
              <ChatView
                key={activeSession.id}
                patient={activePatient}
                session={activeSession}
                onOpenSettings={() => setIsSettingsOpen(true)}
                isLocalOnline={isLocalOnline}
                prefillQuery={prefillChatQuery}
                onClearPrefill={() => setPrefillChatQuery("")}
                autoSendQuery={autoSendChatQuery}
                onClearAutoSend={() => setAutoSendChatQuery("")}
              />
            )}

            {activeTab === "profile" && (
              <PatientCard
                key={activePatient.id}
                patient={activePatient}
                onUpdate={(updated) => {
                  setActivePatient(updated);
                  setPatients(patients.map((p) => (p.id === updated.id ? updated : p)));
                }}
                onDelete={() => setPatientToDelete(activePatient)}
              />
            )}

            {activeTab === "folders" && (
              <DocumentFolders
                patient={activePatient}
                onRefreshLabs={() => {}}
                onNavigateToChat={(query) => {
                  if (query) {
                    setPrefillChatQuery(query);
                  }
                  setActiveTab("chat");
                }}
              />
            )}

            {activeTab === "labs" && (
              <LabCharts patient={activePatient} />
            )}

            {activeTab === "prevent" && (
              <PreventCalculatorView
                patient={activePatient}
                onNavigateToChat={(query) => {
                  if (query) {
                    setPrefillChatQuery(query);
                  }
                  setActiveTab("chat");
                }}
              />
            )}

            {activeTab === "nutrition" && (
              <NutritionView
                patient={activePatient}
                onNavigateToChat={(query) => {
                  if (query) {
                    setPrefillChatQuery(query);
                  }
                  setActiveTab("chat");
                }}
                onStartNewChatWithQuery={handleStartNewChatWithQuery}
              />
            )}

            {activeTab === "lifestyle" && (
              <LifestyleView
                patient={activePatient}
                onNavigateToChat={(query) => {
                  if (query) {
                    setPrefillChatQuery(query);
                  }
                  setActiveTab("chat");
                }}
                onStartNewChatWithQuery={handleStartNewChatWithQuery}
              />
            )}
          </div>
        )}
      </main>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onRefreshStatus={checkLocalStatus}
      />

      {/* New Patient Modal */}
      {isNewPatientModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-3">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                {t.modals.newPatientTitle}
              </h3>
              <button
                onClick={() => setIsNewPatientModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePatientSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 block">{t.modals.fullNameLabel}</label>
                <input
                  type="text"
                  placeholder={t.modals.fullNamePlaceholder}
                  value={newPatientData.full_name || ""}
                  onChange={(e) => setNewPatientData({ ...newPatientData, full_name: e.target.value })}
                  className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 block">
                    {language === "ru" ? "Возраст (лет)" : "Age (years)"}
                  </label>
                  <input
                    type="number"
                    placeholder="35"
                    value={newPatientData.age || ""}
                    onChange={(e) => setNewPatientData({ ...newPatientData, age: Number(e.target.value) || undefined })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 block">{t.modals.genderLabel}</label>
                  <select
                    value={newPatientData.gender || "male"}
                    onChange={(e) => setNewPatientData({ ...newPatientData, gender: e.target.value })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                  >
                    <option value="male">{t.common.male}</option>
                    <option value="female">{t.common.female}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 block">
                    {t.patientCard.height} ({t.common.cm})
                  </label>
                  <input
                    type="number"
                    placeholder="178"
                    value={newPatientData.height || ""}
                    onChange={(e) => setNewPatientData({ ...newPatientData, height: Number(e.target.value) || undefined })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 block">
                    {t.patientCard.weight} ({t.common.kg})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="75.5"
                    value={newPatientData.weight || ""}
                    onChange={(e) => setNewPatientData({ ...newPatientData, weight: Number(e.target.value) || undefined })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-zinc-700 dark:text-zinc-300 mb-1 block font-medium">
                  {t.patientCard.allergies}
                </label>
                <input
                  type="text"
                  placeholder={language === "ru" ? "напр. Пенициллин, цитрусовые, пыльца..." : "e.g. Penicillin, pollen, peanuts..."}
                  value={newPatientData.allergies || ""}
                  onChange={(e) => setNewPatientData({ ...newPatientData, allergies: e.target.value })}
                  className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsNewPatientModalOpen(false)}
                  className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs transition"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isCreatingPatient}
                  className="px-5 py-2 bg-zinc-900 hover:bg-zinc-850 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 rounded-xl text-xs font-semibold shadow transition flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isCreatingPatient && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isCreatingPatient ? (language === "ru" ? "Создание..." : "Creating...") : t.modals.createButton}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Patient Delete Confirmation Modal */}
      {patientToDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center space-x-3.5">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  {t.modals.deletePatientTitle}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {language === "ru" ? "Это действие необратимо" : "This action cannot be undone"}
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/40 rounded-2xl space-y-2 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              <p>
                {t.modals.deletePatientWarning} <strong className="text-zinc-900 dark:text-white font-semibold">{patientToDelete.full_name}</strong>?
              </p>
              <div className="pt-1 text-[11px] text-zinc-600 dark:text-zinc-400 space-y-1">
                <p className="font-semibold text-rose-700 dark:text-rose-400">
                  {language === "ru" ? "Будут безвозвратно удалены:" : "Will be permanently deleted:"}
                </p>
                <ul className="list-disc list-inside space-y-0.5">
                  {language === "ru" ? (
                    <>
                      <li>Все загруженные документы и бланки анализов</li>
                      <li>Извлеченные биомаркеры и динамика показателей</li>
                      <li>Векторные эмбеддинги базы знаний ChromaDB</li>
                      <li>Все сессии диалогов и консультаций с ИИ</li>
                    </>
                  ) : (
                    <>
                      <li>All uploaded documents and lab reports</li>
                      <li>Extracted biomarkers and dynamic metrics</li>
                      <li>ChromaDB vector embeddings</li>
                      <li>All AI consultation sessions and history</li>
                    </>
                  )}
                </ul>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingPatient}
                onClick={() => setPatientToDelete(null)}
                className="px-4 py-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-750 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs font-medium transition disabled:opacity-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isDeletingPatient}
                onClick={handleConfirmDeletePatient}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition disabled:opacity-50"
              >
                {isDeletingPatient ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.common.loading}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.modals.deletePatientConfirmBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Admin Monitor Modal */}
      {user?.is_admin && (
        <AdminMonitorModal
          isOpen={isAdminMonitorOpen}
          onClose={() => setIsAdminMonitorOpen(false)}
        />
      )}

      {/* Interactive New-User Onboarding Guide */}
      <OnboardingGuide
        isOpen={isGuideOpen}
        onClose={handleCloseGuide}
        onSelectTab={setActiveTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />
    </div>
  );
}
