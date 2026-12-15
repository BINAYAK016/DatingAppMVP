import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
} from "react";
import { ModeContext, useTheme, type ColorMode } from "../theme";
import {
  readLanguage,
  writeLanguage,
  applyMode,
  readMode,
  writeMode,
} from "../lib/appearance-device";

import { useColorScheme } from "react-native";
type Preference = ColorMode | "system";
const PreferenceContext = createContext<{
  nepali: boolean;
  changeLanguage: (enabled: boolean) => void;
  preference: Preference;
  selectMode: (mode: Preference) => void;
  saveError: boolean;
} | null>(null);
function DeviceAppearance({ system }: { system: boolean }) {
  const mode = useContext(ModeContext);
  const { C } = useTheme();
  useLayoutEffect(() => {
    applyMode(mode, C.bg, system);
  }, [mode, C.bg, system]);
  return null;
}
export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [nepali, setNepali] = useState(() => {
    try {
      return readLanguage() === "ne";
    } catch {
      return false;
    }
  });
  const changeLanguage = (enabled: boolean) => {
    setNepali(enabled);
    try {
      writeLanguage(enabled ? "ne" : "en");
    } catch {
      setSaveError(true);
    }
  };
  const systemMode = useColorScheme();
  const [preference, setMode] = useState<Preference>(() => {
    try {
      const value = readMode();
      return value === "system" || value === "dark" ? value : "light";
    } catch {
      return "light";
    }
  });
  const [saveError, setSaveError] = useState(false);
  const mode =
    preference === "system"
      ? systemMode === "dark"
        ? "dark"
        : "light"
      : preference;
  function selectMode(next: Preference) {
    setMode(next);
    try {
      writeMode(next);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }
  return (
    <ModeContext.Provider value={mode}>
      <PreferenceContext.Provider
        value={{ preference, selectMode, saveError, nepali, changeLanguage }}
      >
        <DeviceAppearance system={preference === "system"} />
        {children}
      </PreferenceContext.Provider>
    </ModeContext.Provider>
  );
}
export function useAppearance() {
  const mode = useContext(ModeContext);
  const preference = useContext(PreferenceContext);
  if (!preference) throw new Error("AppearanceProvider is required");
  return {
    mode,
    ...preference,
    t: (text: string) =>
      preference.nepali ? (translations[text] ?? text) : text,
  };
}

const translations: Record<string, string> = {
  Discover: "खोज्नुहोस्",
  Chat: "कुराकानी",
  Profile: "प्रोफाइल",
  Sangai: "सँगै",
  "My profile": "मेरो प्रोफाइल",
  "Edit profile": "प्रोफाइल सम्पादन",
  "Preview profile": "प्रोफाइल हेर्नुहोस्",
  Pass: "छोड्नुहोस्",
  Like: "मन पर्‍यो",
  "Super Like": "धेरै मन पर्‍यो",
  "New matches": "नयाँ जोडीहरू",
  Unread: "नपढिएका",
  "Search conversations": "कुराकानी खोज्नुहोस्",
  Conversations: "कुराकानीहरू",
  "Shared with your matches.": "तपाईंका जोडीहरूसँग मात्र साझा गरिएको।",
  "Recent moments": "हालका पलहरू",
  "Two stories. One beginning.": "दुई कथा। एउटै सुरुवात।",
  "Get started": "सुरु गर्नुहोस्",
  "Log in": "लगइन गर्नुहोस्",
  "Explore demo accounts": "नमुना खाताहरू हेर्नुहोस्",
  "Your preferences": "तपाईंका प्राथमिकताहरू",
  "Explore Sangai plans": "सदस्यता योजनाहरू हेर्नुहोस्",
  "Use my own account": "आफ्नै खाता प्रयोग गर्नुहोस्",
  "Profile settings": "प्रोफाइल सेटिङहरू",
  "Just your matches": "आफ्ना जोडीहरू मात्र",
  "A thought, a question, a hello…": "केही लेख्नुहोस्…",
  "Just the two of you": "तपाईंहरू दुई जना मात्र",
  "Send message": "सन्देश पठाउनुहोस्",
  "Typing…": "लेख्दै हुनुहुन्छ…",
  Membership: "सदस्यता",
};
