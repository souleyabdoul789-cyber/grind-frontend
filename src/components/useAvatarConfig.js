import { useEffect, useState } from "react";
import {
  abonnerAvatar,
  obtenirAvatarEnCache,
  initialiserAvatarDepuisProps,
} from "../avatarState.js";

export default function useAvatarConfig(username, initialConfig = null) {
  const [config, setConfig] = useState(() => obtenirAvatarEnCache(username) || initialConfig || null);

  useEffect(() => {
    if (!username) {
      setConfig(initialConfig || null);
      return undefined;
    }
    return abonnerAvatar(username, setConfig, initialConfig);
  }, [username]);

  useEffect(() => {
    if (username && initialConfig) initialiserAvatarDepuisProps(username, initialConfig);
  }, [username, initialConfig?.updated_at]);

  return config;
}
