-- Task ids of the presence guide are English from now on (platform/front/src/checklist/id-map.json).
-- Safe to re-run: only old ids are touched. Stored file paths on disk keep their old folders (the
-- path column is what the API reads, so those files keep working).
CREATE TEMP TABLE id_map (old_id text PRIMARY KEY, new_id text NOT NULL) ON COMMIT DROP;--> statement-breakpoint
INSERT INTO id_map VALUES
  ('identidad-legal', 'legal-identity'),
  ('nap-canonico', 'business-nap'),
  ('descripcion-base', 'base-description'),
  ('categorias-servicios-horarios', 'categories-services-hours'),
  ('logo-variantes', 'logo-variants'),
  ('imagenes-perfil-portada', 'profile-cover-images'),
  ('estrategia-cuentas', 'accounts-strategy'),
  ('dos-administradores', 'two-admins'),
  ('verificacion-dos-pasos', 'two-step-verification'),
  ('gestor-contrasenas', 'password-manager'),
  ('inventario-accesos', 'access-inventory'),
  ('operacion-auditoria-accesos', 'access-audit'),
  ('dominio-propio', 'own-domain'),
  ('dominio-renovacion-bloqueo', 'domain-renewal-lock'),
  ('dns-gestion', 'dns-management'),
  ('correo-dominio', 'domain-email'),
  ('inventario-datos-personales', 'personal-data-inventory'),
  ('politica-privacidad', 'privacy-policy'),
  ('consentimiento-formularios', 'form-consent'),
  ('aviso-cookies', 'cookie-notice'),
  ('terminos-uso', 'terms-of-use'),
  ('derechos-arco', 'data-subject-rights'),
  ('custodios-proveedores', 'data-processors'),
  ('seguridad-brechas', 'security-breaches'),
  ('oficial-proteccion-datos', 'data-protection-officer'),
  ('email-marketing-consentimiento', 'email-marketing-consent'),
  ('mensajeria-consentimiento', 'messaging-consent'),
  ('derechos-imagen-personas', 'image-rights'),
  ('musica-recursos-licencias', 'music-licences'),
  ('propiedad-activos-digitales', 'digital-asset-ownership'),
  ('revision-legal-periodica', 'periodic-legal-review'),
  ('diseno-movil', 'mobile-design'),
  ('arquitectura-paginas', 'page-architecture'),
  ('errores-redirecciones', 'errors-redirects'),
  ('favicon-iconos', 'favicon-icons'),
  ('canales-contacto', 'contact-channels'),
  ('accesibilidad', 'accessibility'),
  ('monitoreo-respaldos', 'monitoring-backups'),
  ('analitica-referencia', 'baseline-analytics'),
  ('titulos-meta', 'titles-meta'),
  ('encabezados-contenido', 'headings-content'),
  ('enlaces-internos', 'internal-links'),
  ('imagenes-optimizadas', 'optimised-images'),
  ('canonicas', 'canonical-urls'),
  ('datos-estructurados-negocio', 'business-structured-data'),
  ('datos-estructurados-sitio', 'site-structured-data'),
  ('palabras-clave', 'keywords'),
  ('plan-contenidos', 'content-plan'),
  ('ia-acceso-rastreadores', 'ai-crawler-access'),
  ('ia-google', 'ai-google'),
  ('ia-bing-copilot', 'ai-bing-copilot'),
  ('ia-contenido-respuestas', 'ai-answer-content'),
  ('ia-menciones', 'ai-mentions'),
  ('ia-monitoreo', 'ai-monitoring'),
  ('ga4-propiedad', 'ga4-property'),
  ('ga4-eventos-clave', 'ga4-key-events'),
  ('ga4-consentimiento', 'ga4-consent'),
  ('ga4-vinculaciones', 'ga4-links'),
  ('gtm-contenedor', 'gtm-container'),
  ('search-console-informes', 'search-console-reports'),
  ('google-cuenta', 'google-account'),
  ('gbp-datos-principales', 'gbp-main-details'),
  ('gbp-servicios-atributos', 'gbp-services-attributes'),
  ('gbp-fotos-video', 'gbp-photos-video'),
  ('gbp-publicaciones', 'gbp-posts'),
  ('gbp-resenas', 'gbp-reviews'),
  ('gbp-mensajes-preguntas', 'gbp-messages-questions'),
  ('gbp-accesos-suspension', 'gbp-access-suspension'),
  ('apple-imagenes', 'apple-images'),
  ('apple-acciones', 'apple-actions'),
  ('apple-calificaciones', 'apple-ratings'),
  ('ficha-maestra-nap', 'master-nap-sheet'),
  ('paginas-amarillas-pa', 'yellow-pages-pa'),
  ('camaras-gremios', 'chambers-guilds'),
  ('directorios-b2b', 'b2b-directories'),
  ('directorios-sector', 'sector-directories'),
  ('auditoria-nap', 'nap-audit'),
  ('resenas-proceso', 'reviews-process'),
  ('resenas-politica-respuesta', 'reviews-reply-policy'),
  ('resenas-monitoreo', 'reviews-monitoring'),
  ('meta-verificacion-negocio', 'meta-business-verification'),
  ('meta-facebook-pagina', 'meta-facebook-page'),
  ('meta-facebook-informacion', 'meta-facebook-info'),
  ('meta-facebook-imagenes', 'meta-facebook-images'),
  ('meta-facebook-accesos', 'meta-facebook-access'),
  ('meta-instagram-profesional', 'meta-instagram-professional'),
  ('meta-instagram-perfil', 'meta-instagram-profile'),
  ('meta-instagram-destacadas', 'meta-instagram-highlights'),
  ('meta-instagram-vinculo', 'meta-instagram-link'),
  ('meta-whatsapp-eleccion', 'meta-whatsapp-choice'),
  ('meta-whatsapp-perfil', 'meta-whatsapp-profile'),
  ('meta-whatsapp-mensajes', 'meta-whatsapp-messages'),
  ('meta-whatsapp-enlaces', 'meta-whatsapp-links'),
  ('meta-dominio', 'meta-domain'),
  ('meta-socios-agencia', 'meta-agency-partners'),
  ('meta-one-verificado', 'meta-one-verified'),
  ('linkedin-pagina', 'linkedin-page'),
  ('linkedin-informacion', 'linkedin-info'),
  ('linkedin-imagenes', 'linkedin-images'),
  ('linkedin-boton', 'linkedin-button'),
  ('linkedin-perfiles-equipo', 'linkedin-team-profiles'),
  ('linkedin-verificacion', 'linkedin-verification'),
  ('tiktok-cuenta-empresa', 'tiktok-business-account'),
  ('tiktok-perfil', 'tiktok-profile'),
  ('tiktok-musica-comercial', 'tiktok-commercial-music'),
  ('otras-reservar-usuario', 'other-reserve-handle'),
  ('youtube-canal', 'youtube-channel'),
  ('otras-threads', 'other-threads'),
  ('otras-x', 'other-x'),
  ('otras-pinterest', 'other-pinterest'),
  ('otras-pagina-enlaces', 'other-links-page'),
  ('google-ads-cuenta', 'google-ads-account'),
  ('meta-cuenta-anuncios', 'meta-ad-account'),
  ('operacion-herramienta', 'operations-tool'),
  ('operacion-aprobacion', 'operations-approval'),
  ('operacion-utm', 'operations-utm'),
  ('operacion-pilares-cadencia', 'operations-pillars-cadence'),
  ('operacion-reporte-mensual', 'operations-monthly-report'),
  ('operacion-respuesta', 'operations-response'),
  ('operacion-crisis', 'operations-crisis'),
  ('email-herramienta', 'email-tool'),
  ('email-dominio-envio', 'email-sending-domain'),
  ('email-audiencia', 'email-audience'),
  ('email-formulario', 'email-form'),
  ('email-bienvenida', 'email-welcome'),
  ('email-plantilla', 'email-template'),
  ('email-pie-baja', 'email-footer-unsubscribe'),
  ('email-entregabilidad', 'email-deliverability'),
  ('transaccional-inventario', 'transactional-inventory'),
  ('transaccional-envio', 'transactional-sending'),
  ('transaccional-plantillas', 'transactional-templates'),
  ('transaccional-cobros', 'transactional-billing'),
  ('seguimiento-postventa', 'after-sales-follow-up'),
  ('crm-herramienta', 'crm-tool'),
  ('crm-etapas', 'crm-stages'),
  ('crm-captura', 'crm-capture'),
  ('crm-asignacion', 'crm-assignment'),
  ('mensajes-faq', 'messages-faq'),
  ('mensajes-meta-automaticos', 'messages-meta-automatic'),
  ('mensajes-asistente', 'messages-assistant'),
  ('mensajes-bandeja', 'messages-inbox'),
  ('reservas-enlace', 'bookings-link'),
  ('reservas-recordatorios', 'bookings-reminders'),
  ('reservas-google', 'bookings-google'),
  ('seguimiento-pedir-resena', 'follow-up-ask-review'),
  ('seguimiento-alertas-resenas', 'follow-up-review-alerts'),
  ('conectores-herramienta', 'connectors-tool'),
  ('conectores-mapa', 'connectors-map'),
  ('conectores-errores', 'connectors-errors'),
  ('perfil-negocio', 'business-profile');--> statement-breakpoint
CREATE TEMP TABLE field_map (old_item text, item text, old_field text, field text) ON COMMIT DROP;--> statement-breakpoint
INSERT INTO field_map VALUES
  ('identidad-legal', 'legal-identity', 'aviso-de-operacion-number', 'operating-notice-number'),
  ('perfil-negocio', 'business-profile', 'documentos', 'documents');--> statement-breakpoint
-- exact quoted ids inside json text: "old" or \"old\" (a json string inside a json string)
CREATE FUNCTION pg_temp.remap_ids(txt text) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE r record;
BEGIN
  FOR r IN SELECT old_id, new_id FROM id_map LOOP
    txt := regexp_replace(txt, '(\\*")' || r.old_id || '(\\*")', '\1' || r.new_id || '\2', 'g');
  END LOOP;
  RETURN txt;
END $f$;--> statement-breakpoint
-- progress: the row id, a renamed field key inside values, the profile's plan-add list and scan json
UPDATE dsm_checklist_progress p SET item_id = m.new_id FROM id_map m
  WHERE p.item_id = m.old_id AND NOT EXISTS (SELECT 1 FROM dsm_checklist_progress q WHERE q.tenant_id = p.tenant_id AND q.item_id = m.new_id);--> statement-breakpoint
UPDATE dsm_checklist_progress p SET item_id = 'business-profile'
  WHERE p.item_id = 'perfil-negocio' AND NOT EXISTS (SELECT 1 FROM dsm_checklist_progress q WHERE q.tenant_id = p.tenant_id AND q.item_id = 'business-profile');--> statement-breakpoint
UPDATE dsm_checklist_progress p SET "values" = (p."values" - f.old_field) || jsonb_build_object(f.field, p."values" -> f.old_field)
  FROM field_map f WHERE p.item_id = f.item AND p."values" ? f.old_field;--> statement-breakpoint
UPDATE dsm_checklist_progress SET "values" = jsonb_set("values", '{plan-add}', to_jsonb((
    SELECT string_agg(coalesce(m.new_id, x.id), ',' ORDER BY x.n)
    FROM unnest(string_to_array("values" ->> 'plan-add', ',')) WITH ORDINALITY AS x(id, n)
    LEFT JOIN id_map m ON m.old_id = btrim(x.id)
  )))
  WHERE item_id = 'business-profile' AND coalesce("values" ->> 'plan-add', '') <> '';--> statement-breakpoint
UPDATE dsm_checklist_progress SET "values" = pg_temp.remap_ids("values"::text)::jsonb
  WHERE item_id = 'business-profile' AND "values"::text ~ '"';--> statement-breakpoint
-- files and help requests
UPDATE dsm_checklist_files x SET item_id = m.new_id FROM id_map m WHERE x.item_id = m.old_id;--> statement-breakpoint
UPDATE dsm_checklist_files SET item_id = 'business-profile' WHERE item_id = 'perfil-negocio';--> statement-breakpoint
UPDATE dsm_checklist_files x SET field_id = f.field FROM field_map f WHERE x.item_id = f.item AND x.field_id = f.old_field;--> statement-breakpoint
UPDATE dsm_help_requests h SET item_id = m.new_id FROM id_map m WHERE h.item_id = m.old_id;--> statement-breakpoint
-- presence jobs: task ids inside input and step outputs
UPDATE dsm_jobs SET input = pg_temp.remap_ids(input::text)::jsonb
  WHERE workflow_id LIKE 'presence-%' AND input::text ~ '"';--> statement-breakpoint
UPDATE dsm_job_steps s SET output = pg_temp.remap_ids(s.output::text)::jsonb
  FROM dsm_jobs j WHERE j.id = s.job_id AND j.workflow_id LIKE 'presence-%' AND s.output IS NOT NULL;
