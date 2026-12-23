// The brand kit's slots (same ids as front/src/checklist/kit.ts: storage keys, never renamed). `es` is the label the AI prompts use.
export type KitSlot = { kind: "file" | "text" | "long" | "colors" | "font"; es: string; multiple?: boolean; /** File slots: the portal's `accept` list (same strings as front kit.ts). */ accept?: string };
const IMG = "image/*";
const LOGO = "image/png,image/svg+xml,image/webp,image/jpeg";
const VEC = "image/svg+xml,application/pdf,application/postscript,.ai,.eps";
const VID = "video/mp4,video/quicktime,video/webm";
export const KIT_ITEM = "media-kit";
export const KIT_SLOTS: Record<string, KitSlot> = {
  "logo-primary": { kind: "file", es: "Logo principal", accept: LOGO },
  "logo-dark": { kind: "file", es: "Logo para fondo oscuro", accept: LOGO },
  "logo-symbol": { kind: "file", es: "Isotipo cuadrado", accept: LOGO },
  "logo-vector": { kind: "file", es: "Archivos vectoriales originales", multiple: true, accept: VEC },
  "favicon": { kind: "file", es: "Favicon", accept: "image/*,.ico" },
  "app-icon": { kind: "file", es: "Icono de app (apple-touch-icon)", accept: "image/png" },
  "logo-usage": { kind: "long", es: "Reglas de uso del logo" },
  "color-usage": { kind: "long", es: "Cómo se usan los colores" },
  "font-notes": { kind: "long", es: "Pesos, tamaños y licencia" },
  "profile-picture": { kind: "file", es: "Foto de perfil", accept: IMG },
  "social-default": { kind: "file", es: "Imagen para compartir (1200 x 630)", accept: IMG },
  "cover-google": { kind: "file", es: "Portada de Google", accept: IMG },
  "cover-facebook": { kind: "file", es: "Portada de Facebook", accept: IMG },
  "cover-linkedin": { kind: "file", es: "Portada de LinkedIn", accept: IMG },
  "cover-youtube": { kind: "file", es: "Banner de YouTube", accept: IMG },
  "cover-x": { kind: "file", es: "Encabezado de X", accept: IMG },
  "cover-team": { kind: "file", es: "Portadas para perfiles del equipo", multiple: true, accept: IMG },
  "highlight-covers": { kind: "file", es: "Portadas de destacadas de Instagram", multiple: true, accept: IMG },
  "photos": { kind: "file", es: "Fotos del negocio", multiple: true, accept: IMG },
  "photo-storefront": { kind: "file", es: "Foto de la fachada", accept: IMG },
  "photos-team": { kind: "file", es: "Fotos del equipo", multiple: true, accept: IMG },
  "videos": { kind: "file", es: "Videos", multiple: true, accept: VID },
  "photo-style": { kind: "long", es: "Estilo de las fotos" },
  "qr-reviews": { kind: "file", es: "QR para pedir reseñas", accept: IMG },
  "qr-whatsapp": { kind: "file", es: "QR de WhatsApp", accept: IMG },
  "tagline": { kind: "text", es: "Eslogan" },
  "personality": { kind: "text", es: "Personalidad (3 a 5 adjetivos)" },
  "tone": { kind: "text", es: "Tono" },
  "address": { kind: "text", es: "Cómo se trata al cliente" },
  "emoji": { kind: "text", es: "Emojis" },
  "words-use": { kind: "long", es: "Palabras que sí usamos" },
  "words-avoid": { kind: "long", es: "Palabras que no usamos" },
  "sample-phrases": { kind: "long", es: "Frases de ejemplo" },
  "hashtags": { kind: "text", es: "Hashtags de marca" },
  "dos": { kind: "long", es: "Siempre" },
  "donts": { kind: "long", es: "Nunca" },
  "legal-mentions": { kind: "long", es: "Menciones legales obligatorias" },
  "colors": { kind: "colors", es: "Paleta" },
  "font-heading": { kind: "font", es: "Fuente de títulos" },
  "font-body": { kind: "font", es: "Fuente de texto" },
};
