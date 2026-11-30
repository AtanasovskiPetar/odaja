// The photo camera in Present mode: the camera at eye level, looking level,
// with the picture shifted up to take in the house (as an architectural
// photographer's shift lens does), so vertical lines stay vertical. Orbiting
// goes round the house at that height. Not saved.
import { create } from "zustand";

export const usePhoto = create<{ photo: boolean; setPhoto(photo: boolean): void }>((set) => ({
  photo: false,
  setPhoto: (photo) => set({ photo }),
}));
