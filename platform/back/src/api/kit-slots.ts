// The brand kit's slots (same ids as front/src/checklist/kit.ts: storage keys, never renamed). `es` is the label the AI prompts use.
export type KitSlot = { kind: "file" | "text" | "long" | "colors" | "font"; es: string; multiple?: boolean; /** File slots: the portal's `accept` list (same strings as front kit.ts). */ accept?: string; /** File slots whose images get a public link (media/public-files.ts); default private. */ public?: boolean; /** Text slots that are public copy: also written per other language (`slot@lang`). Same list as front kit.ts. */ copy?: boolean };
const IMG = "image/*";
const LOGO = "image/png,image/svg+xml,image/webp,image/jpeg";
const VEC = "image/svg+xml,application/pdf,application/postscript,.ai,.eps";
const VID = "video/mp4,video/quicktime,video/webm";
export const KIT_ITEM = "media-kit";
/** How a file target is named in the API and MCP: `kit:<slot>` or `task/field`. */
export const targetOf = (itemId: string, fieldId: string) => (itemId === KIT_ITEM ? `kit:${fieldId}` : `${itemId}/${fieldId}`);
export const KIT_SLOTS: Record<string, KitSlot> = {
  "logo-primary": { kind: "file", es: "Logo principal", accept: LOGO, public: true },
  "logo-dark": { kind: "file", es: "Logo para fondo oscuro", accept: LOGO, public: true },
  "logo-symbol": { kind: "file", es: "Isotipo cuadrado", accept: LOGO, public: true },
  "logo-vector": { kind: "file", es: "Archivos vectoriales originales", multiple: true, accept: VEC },
  "favicon": { kind: "file", es: "Favicon", accept: "image/*,.ico", public: true },
  "app-icon": { kind: "file", es: "Icono de app (apple-touch-icon)", accept: "image/png", public: true },
  "logo-usage": { kind: "long", es: "Reglas de uso del logo" },
  "color-usage": { kind: "long", es: "Cómo se usan los colores" },
  "font-notes": { kind: "long", es: "Pesos, tamaños y licencia" },
  "profile-picture": { kind: "file", es: "Foto de perfil", accept: IMG, public: true },
  "social-default": { kind: "file", es: "Imagen para compartir (1200 x 630)", accept: IMG, public: true },
  "cover-google": { kind: "file", es: "Portada de Google", accept: IMG, public: true },
  "cover-facebook": { kind: "file", es: "Portada de Facebook", accept: IMG, public: true },
  "cover-linkedin": { kind: "file", es: "Portada de LinkedIn", accept: IMG, public: true },
  "cover-youtube": { kind: "file", es: "Banner de YouTube", accept: IMG, public: true },
  "cover-x": { kind: "file", es: "Encabezado de X", accept: IMG, public: true },
  "cover-team": { kind: "file", es: "Portadas para perfiles del equipo", multiple: true, accept: IMG, public: true },
  "highlight-covers": { kind: "file", es: "Portadas de destacadas de Instagram", multiple: true, accept: IMG, public: true },
  "photos": { kind: "file", es: "Fotos del negocio", multiple: true, accept: IMG, public: true },
  "photo-storefront": { kind: "file", es: "Foto de la fachada", accept: IMG, public: true },
  "photos-team": { kind: "file", es: "Fotos del equipo", multiple: true, accept: IMG, public: true },
  "videos": { kind: "file", es: "Videos", multiple: true, accept: VID },
  "photo-style": { kind: "long", es: "Estilo de las fotos" },
  "qr-reviews": { kind: "file", es: "QR para pedir reseñas", accept: IMG, public: true },
  "qr-whatsapp": { kind: "file", es: "QR de WhatsApp", accept: IMG, public: true },
  "tagline": { kind: "text", es: "Eslogan", copy: true },
  "personality": { kind: "text", es: "Personalidad (3 a 5 adjetivos)" },
  "tone": { kind: "text", es: "Tono" },
  "address": { kind: "text", es: "Cómo se trata al cliente" },
  "emoji": { kind: "text", es: "Emojis" },
  "words-use": { kind: "long", es: "Palabras que sí usamos" },
  "words-avoid": { kind: "long", es: "Palabras que no usamos" },
  "sample-phrases": { kind: "long", es: "Frases de ejemplo", copy: true },
  "hashtags": { kind: "text", es: "Hashtags de marca", copy: true },
  "dos": { kind: "long", es: "Siempre" },
  "donts": { kind: "long", es: "Nunca" },
  "legal-mentions": { kind: "long", es: "Menciones legales obligatorias" },
  "colors": { kind: "colors", es: "Paleta" },
  "font-heading": { kind: "font", es: "Fuente de títulos" },
  "font-body": { kind: "font", es: "Fuente de texto" },
};
