// English / Spanish for the web app and the customer portal.
//
// The pages are written in English. When Spanish is picked, this file
// translates text as it appears on the page (buttons, labels, messages from
// the API, activity lines, printouts) and shows dates in Spanish. Names, notes
// and anything else people type are never translated: only text that matches
// a known English phrase below changes.
//
// The choice is remembered on the device. The first time, it follows the
// phone or computer's language. Load this file before the page's own script.
(function () {
  const KEY = "bf_lang";
  const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  let lang = saved === "es" || saved === "en" ? saved : /^es\b/i.test(navigator.language || "") ? "es" : "en";

  /* ---------- Dates in Spanish ---------- */
  // Every date on the pages is formatted with the browser's language; in
  // Spanish they use es-US instead ("lun, 7 de dic"). Calls that name a
  // language themselves (like "en-CA" for 2026-12-07) are left alone.
  for (const m of ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"]) {
    const original = Date.prototype[m];
    Date.prototype[m] = function (locale, options) {
      return original.call(this, locale === undefined && lang === "es" ? "es-US" : locale, options);
    };
  }

  /* ---------- Words and phrases ---------- */
  const ES = {
    // Statuses, roles and kinds
    "Planning": "Planeación", "Active": "Activo", "On hold": "En pausa", "Complete": "Terminado",
    "In progress": "En curso", "Owner": "Dueño", "Office": "Oficina", "Field": "Campo",
    "Draft": "Borrador", "Sent": "Enviado", "Approved": "Aprobado", "Declined": "Rechazado",
    "Void": "Anulada", "Partly paid": "Pago parcial", "Paid": "Pagado", "Overdue": "Vencida", "Due": "Por pagar",
    "Waiting for you": "Espera tu respuesta",
    "Labor": "Mano de obra", "Materials": "Materiales", "Subcontractor": "Subcontratista", "Equipment": "Equipo", "Other": "Otro",
    "Check": "Cheque", "Card": "Tarjeta", "Cash": "Efectivo", "Zelle": "Zelle", "Bank transfer": "Transferencia bancaria",
    "Everything, including inviting people and changing roles.": "Todo, incluso invitar personas y cambiar roles.",
    "Jobs, clients, daily logs, photos, to-dos and everyone's time. Can't manage the team.": "Trabajos, clientes, reportes diarios, fotos, pendientes y las horas de todos. No puede administrar el equipo.",
    "Sees every job. Clocks in and out, adds daily logs, photos and to-dos, and edits only their own logs and photos.": "Ve todos los trabajos. Marca entrada y salida, agrega reportes diarios, fotos y pendientes, y solo edita sus propios reportes y fotos.",

    // Signing in
    "Create your account": "Crea tu cuenta", "Log in": "Iniciar sesión", "Company name": "Nombre de la empresa",
    "Your name": "Tu nombre", "Email": "Correo electrónico", "Password": "Contraseña", "Create account": "Crear cuenta",
    "Already have an account? Log in": "¿Ya tienes cuenta? Inicia sesión", "New here? Create an account": "¿Eres nuevo? Crea una cuenta",
    "Forgot your password? Ask your company’s owner for a reset link from the Team page.": "¿Olvidaste tu contraseña? Pídele al dueño de tu empresa un enlace para restablecerla desde la página Equipo.",
    "Forgot password?": "¿Olvidaste tu contraseña?", "Reset your password": "Restablece tu contraseña",
    "Enter the email you log in with and we’ll send you a link to set a new password.": "Escribe el correo con el que inicias sesión y te mandaremos un enlace para elegir una contraseña nueva.",
    "Send link": "Enviar enlace", "Back to log in": "Volver a iniciar sesión", "Check your email": "Revisa tu correo",
    "If that email has a BuildFree login, we sent it a link to set a new password. It can take a few minutes; check your spam folder too.": "Si ese correo tiene una cuenta de BuildFree, le mandamos un enlace para elegir una contraseña nueva. Puede tardar unos minutos; revisa también la carpeta de correo no deseado.",
    "BuildFree can't send email yet. Ask your company's owner for a password reset link.": "BuildFree todavía no puede mandar correos. Pídele al dueño de tu empresa un enlace para restablecer tu contraseña.",
    "Email the link to them": "Mandarle el enlace por correo", "Send invite": "Enviar invitación",
    "This link doesn’t work": "Este enlace no funciona", "Go to log in": "Ir a iniciar sesión", "Choose a password": "Elige una contraseña",
    "Join team": "Unirme al equipo", "The two passwords don’t match.": "Las dos contraseñas no coinciden.",
    "Set a new password": "Crea una contraseña nueva", "New password": "Contraseña nueva", "Type it again": "Escríbela otra vez",
    "Save and log in": "Guardar e iniciar sesión", "Remembered it? Log in": "¿La recordaste? Inicia sesión",
    "Can’t reach the server. Make sure the API is running.": "No se puede conectar con el servidor. Revisa que la API esté funcionando.",
    "Can’t reach the server. Check your connection and try again.": "No se puede conectar con el servidor. Revisa tu conexión e inténtalo otra vez.",
    "Your session expired. Log in again.": "Tu sesión expiró. Vuelve a iniciar sesión.",
    "Email or password is incorrect.": "El correo o la contraseña no son correctos.",

    // Main screens
    "Jobs": "Trabajos", "Time": "Horas", "Clients": "Clientes", "Team": "Equipo", "Log out": "Cerrar sesión",
    "Open jobs": "Trabajos abiertos", "My open jobs": "Mis trabajos abiertos", "All jobs": "Todos los trabajos",
    "Newest": "Más recientes", "Job number": "Número de trabajo", "Name": "Nombre", "Start date": "Fecha de inicio",
    "No jobs match.": "Ningún trabajo coincide.", "No jobs yet.": "Todavía no hay trabajos.", "New job": "Nuevo trabajo",
    "Search by name, number, address or client": "Busca por nombre, número, dirección o cliente", "Search jobs": "Buscar trabajos",
    "Show": "Mostrar", "Sort by": "Ordenar por", "Edit": "Editar", "Delete to-do": "Borrar pendiente",
    "Delete this to-do?": "¿Borrar este pendiente?", "Nothing here.": "Nada por aquí.", "Today": "Hoy",
    "Pick a job on the left, or work through your to-dos below.": "Elige un trabajo a la izquierda o revisa tus pendientes abajo.",
    "Create your first job to get started.": "Crea tu primer trabajo para empezar.",
    "No jobs yet. The office adds jobs, and they show up here.": "Todavía no hay trabajos. La oficina los agrega y aparecen aquí.",
    "Past due": "Atrasados", "Due today": "Para hoy", "Upcoming and no date": "Próximos y sin fecha",
    "Recent activity from your team": "Actividad reciente de tu equipo", "Non-workday": "Día no laboral", "Loading…": "Cargando…",
    "This week": "Esta semana", "Nothing assigned to you this week.": "No tienes nada asignado esta semana.",
    "Nothing on the schedule this week.": "No hay nada en el calendario esta semana.", "Previous week": "Semana anterior", "Next week": "Semana siguiente",
    "Only what's assigned to me": "Solo lo que tengo asignado", "Schedule": "Calendario", "Add": "Agregar",
    "Take off the schedule": "Quitar del calendario", "Late": "Atrasado",
    "Nothing scheduled yet. Add the work, inspections and deliveries for this job.": "Todavía no hay nada programado. Agrega el trabajo, las inspecciones y las entregas de este trabajo.",
    "Nothing scheduled yet.": "Todavía no hay nada programado.", "(you)": "(tú)", "Optional": "Opcional",
    "Edit schedule item": "Editar actividad del calendario", "Add to the schedule": "Agregar al calendario", "What": "Qué",
    "Framing, rough inspection, cabinet delivery…": "Estructura, inspección preliminar, entrega de gabinetes…",
    "Start": "Inicio", "End": "Fin", "Leave the end blank for a one-day item.": "Deja el fin en blanco si dura un solo día.",
    "Assigned to": "Asignado a", "Notes": "Notas", "Save changes": "Guardar cambios", "Add to schedule": "Agregar al calendario",
    "Sun": "Dom", "Mon": "Lun", "Tue": "Mar", "Wed": "Mié", "Thu": "Jue", "Fri": "Vie", "Sat": "Sáb",
    "Date": "Fecha", "Day off": "Día libre", "No days off added yet.": "Todavía no hay días libres.", "Saved": "Guardado",
    "Save work calendar": "Guardar calendario laboral", "Work calendar": "Calendario laboral",
    "The days your company works. The agenda marks the rest, and the schedule counts only workdays.": "Los días que trabaja tu empresa. La agenda marca los demás, y el calendario solo cuenta días laborales.",
    "Holidays and other days off": "Días festivos y otros días libres", "Add a day off": "Agregar día libre",
    "Show more": "Ver más", "Show activity from": "Ver actividad de", "Everyone": "Todos",
    "Nothing yet. Changes your team makes show up here.": "Nada todavía. Los cambios que haga tu equipo aparecen aquí.",
    "Just now": "Justo ahora", "Job photo": "Foto del trabajo", "Open photo": "Abrir foto", "Photo": "Foto",
    "Add a caption": "Agrega una descripción", "Caption": "Descripción", "Save caption": "Guardar descripción",
    "Previous": "Anterior", "Next": "Siguiente", "Delete this photo? This can’t be undone.": "¿Borrar esta foto? No se puede deshacer.",
    "Delete photo": "Borrar foto", "Close": "Cerrar", "Status": "Estado", "Add photos": "Agregar fotos",

    // Job photos and folders
    "Photos": "Fotos", "Upload photos": "Subir fotos", "New folder": "Nueva carpeta", "Rename folder": "Cambiar nombre de carpeta",
    "Select": "Seleccionar", "Choose all": "Elegir todas", "Clear": "Quitar selección", "Move to folder": "Mover a carpeta",
    "Not in a folder": "Sin carpeta", "Daily log": "Reporte diario",
    "Choose photos": "Elegir fotos", "Folder": "Carpeta", "Caption (optional, for all of them)": "Descripción (opcional, para todas)",
    "Upload": "Subir", "Like Walk, Demo or Final": "Como Recorrido, Demolición o Final", "Folder name": "Nombre de la carpeta",
    "The folder is kept once photos are in it.": "La carpeta se guarda cuando tenga fotos.", "Create folder": "Crear carpeta",
    "To folder": "A la carpeta", "Move": "Mover", "New name": "Nombre nuevo", "Rename": "Cambiar nombre",
    "Leave it empty to take them out of their folder. Daily log photos stay in their log too.": "Déjalo vacío para sacarlas de su carpeta. Las fotos de reportes diarios también se quedan en su reporte.",
    "Choose this photo": "Elegir esta foto", "Field crew can only move photos they added": "El personal de campo solo puede mover las fotos que agregó",
    "No photos yet. Upload walk-through photos before an estimate, and progress photos as the job goes, to look back on and go over with the customer.": "Todavía no hay fotos. Sube fotos del recorrido antes de un estimado, y fotos del avance durante el trabajo, para revisarlas después y repasarlas con el cliente.",
    "Field crew can only move their own photos.": "El personal de campo solo puede mover sus propias fotos.",
    "Move up to 500 photos at a time.": "Mueve hasta 500 fotos a la vez.", "Give the folder and its new name.": "Indica la carpeta y su nombre nuevo.",
    "moved photos out of their folder": "sacó fotos de su carpeta",
    "What happened on site today?": "¿Qué pasó hoy en la obra?", "Crew on site": "Personal en la obra", "Add log": "Agregar reporte",
    "+ Photos": "+ Fotos", "New to-do": "Nuevo pendiente", "Due date": "Fecha límite", "Edit job": "Editar trabajo", "Delete": "Borrar",
    "No address or dates yet": "Todavía sin dirección ni fechas", "Client": "Cliente", "No client yet": "Todavía sin cliente",
    "Project managers": "Gerentes de proyecto", "Add a project manager": "Agregar un gerente de proyecto", "None yet": "Ninguno todavía",
    "Daily logs": "Reportes diarios", "Delete this daily log?": "¿Borrar este reporte diario?", "No logs yet.": "Todavía no hay reportes.",
    "To-dos": "Pendientes", "No to-dos yet.": "Todavía no hay pendientes.",
    "Photos you add to daily logs show up here.": "Las fotos que agregues a los reportes diarios aparecen aquí.",
    "Recent activity": "Actividad reciente", "Add client": "Agregar cliente", "No clients yet": "Todavía no hay clientes",
    "Add a client so you can attach them to projects.": "Agrega un cliente para asignarlo a tus trabajos.", "Phone": "Teléfono",
    "No email": "Sin correo", "No phone": "Sin teléfono", "Invite someone": "Invitar a alguien", "Role": "Rol",
    "Change password": "Cambiar contraseña", "Makes a link they can use to set a new password": "Crea un enlace para que pongan una contraseña nueva",
    "Reset password": "Restablecer contraseña", "Remove": "Quitar", "Makes a new link. The old one stops working.": "Crea un enlace nuevo. El anterior deja de funcionar.",
    "New link": "Enlace nuevo", "Cancel": "Cancelar", "What each role can do": "Qué puede hacer cada rol",
    "Create invite link": "Crear enlace de invitación", "Join our team on BuildFree": "Únete a nuestro equipo en BuildFree",
    "Reset your BuildFree password": "Restablece tu contraseña de BuildFree", "Change your password": "Cambia tu contraseña",
    "Current password": "Contraseña actual", "You’ll stay logged in here and be logged out on every other device.": "Seguirás con la sesión abierta aquí y se cerrará en todos tus otros dispositivos.",
    "The two new passwords don’t match.": "Las dos contraseñas nuevas no coinciden.", "Link": "Enlace", "Copied": "Copiado",
    "Copy link": "Copiar enlace", "Text it": "Mandar por mensaje", "Email it": "Mandar por correo", "Done": "Listo",
    "Job name": "Nombre del trabajo", "Address": "Dirección",
    "End date": "Fecha de fin", "Create job": "Crear trabajo", "Edit client": "Editar cliente", "Edit daily log": "Editar reporte diario",
    "Edit to-do": "Editar pendiente", "To-do": "Pendiente", "Are you sure?": "¿Estás seguro?", "Directions in your maps app": "Cómo llegar en tu app de mapas",

    // Estimates and change orders
    "Change order": "Orden de cambio", "Estimate": "Estimado", "Estimates": "Estimados", "New estimate": "Nuevo estimado",
    "No estimates yet. Price out the job with labor, materials and subs.": "Todavía no hay estimados. Cotiza el trabajo con mano de obra, materiales y subcontratistas.",
    "Change orders": "Órdenes de cambio", "New change order": "Nueva orden de cambio", "Original": "Original",
    "No approved estimate": "Sin estimado aprobado", "Revised contract": "Contrato revisado",
    "No change orders yet. Add one when the scope or price changes after the estimate is approved.": "Todavía no hay órdenes de cambio. Agrega una cuando cambie el alcance o el precio después de aprobar el estimado.",
    "Customer sees": "El cliente ve", "Subtotal": "Subtotal", "Total": "Total", "Only you see": "Solo tú ves", "Your cost": "Tu costo",
    "Profit": "Ganancia", "Margin": "Margen", "Margin is under 15%.": "El margen es menor al 15%.", "What’s included": "Qué incluye",
    "Qty": "Cant.", "Unit cost": "Costo unitario", "Remove line": "Quitar línea", "Description": "Descripción", "Category": "Categoría",
    "Unit": "Unidad", "Price": "Precio", "Amount": "Importe", "Leave without saving your changes?": "¿Salir sin guardar tus cambios?",
    "Estimate status": "Estado del estimado", "Print": "Imprimir",
    "Copy the last saved version? Your unsaved changes won’t be in the copy.": "¿Copiar la última versión guardada? Tus cambios sin guardar no estarán en la copia.",
    "Copy": "Copiar", "Tip: approve the job’s estimate first, so this change adds to the original contract.": "Consejo: aprueba primero el estimado del trabajo, para que este cambio se sume al contrato original.",
    "Title": "Título", "What changed, e.g. Owner added 4 outlets in kitchen": "Qué cambió, p. ej. el dueño agregó 4 contactos en la cocina",
    "Days added to schedule": "Días agregados al calendario", "Markup %": "Recargo %", "Sales tax % (materials)": "Impuesto % (materiales)",
    "For work taken out, enter a negative unit cost to give the customer a credit.": "Para trabajo que se quita, pon un costo unitario negativo para darle un crédito al cliente.",
    "+ Add line": "+ Agregar línea", "Reason and details for the customer": "Motivo y detalles para el cliente", "Notes for the customer": "Notas para el cliente",
    "Why the change is needed, what’s added or removed, and anything the customer should know": "Por qué se necesita el cambio, qué se agrega o quita, y lo que el cliente deba saber",
    "Scope, exclusions, payment terms, how long the price is good for": "Alcance, exclusiones, condiciones de pago y cuánto tiempo vale el precio",
    "Previously approved changes": "Cambios aprobados antes", "This change order": "Esta orden de cambio", "New contract total": "Nuevo total del contrato",
    "Prepared for": "Preparado para", "Job": "Trabajo", "Unit price": "Precio unitario", "Reason and details": "Motivo y detalles", "Accepted by": "Aceptado por",

    // Invoices
    "Invoices and payments": "Facturas y pagos", "New invoice": "Nueva factura", "Contract": "Contrato", "Invoiced": "Facturado",
    "Balance due": "Saldo pendiente", "Left to bill": "Por facturar",
    "No invoices yet. Bill a deposit or progress payment against the contract.": "Todavía no hay facturas. Cobra un anticipo o un pago parcial del contrato.",
    "Deposit": "Anticipo", "What this bills for": "Qué se cobra", "No lines.": "Sin líneas.", "Add a line, or use the quick buttons below.": "Agrega una línea o usa los botones rápidos de abajo.",
    "Percent of contract": "Porcentaje del contrato", "% of contract": "% del contrato", "Remaining contract balance": "Saldo restante del contrato",
    "Approve an estimate to bill a percent of the contract.": "Aprueba un estimado para cobrar un porcentaje del contrato.", "Invoice status": "Estado de la factura",
    "Method": "Forma de pago", "Reference": "Referencia", "Check #, last 4": "Núm. de cheque, últimos 4", "Record payment": "Registrar pago",
    "Payments": "Pagos", "Invoice total": "Total de la factura", "Delete payment": "Borrar pago",
    "Recording a payment marks this invoice sent.": "Al registrar un pago, la factura queda como enviada.",
    "This invoice has payments, so its lines are locked. Delete a payment first if it was a mistake.": "Esta factura tiene pagos, así que sus líneas están bloqueadas. Borra primero el pago si fue un error.",
    "This invoice is void. Set it back to draft to change it.": "Esta factura está anulada. Regrésala a borrador para cambiarla.",
    "Invoice date": "Fecha de la factura", "How to pay (check payable to, Zelle phone or email), thank-you note": "Cómo pagar (cheque a nombre de, teléfono o correo de Zelle) y una nota de agradecimiento",
    "Create invoice": "Crear factura", "Contract total": "Total del contrato", "Already invoiced": "Ya facturado",
    "Payments can be recorded once the invoice is saved.": "Puedes registrar pagos cuando la factura esté guardada.", "Bill to": "Facturar a",
    "Paid in full": "Pagada por completo",

    // Time clock
    "You’re on the clock here": "Estás trabajando aquí", "You’re on the clock": "Estás trabajando", "Clock out": "Marcar salida",
    "Switch to this job": "Cambiar a este trabajo", "Switch job": "Cambiar de trabajo", "Time clock": "Reloj checador", "Clock in here": "Marcar entrada aquí",
    "Once there’s an open job, you can clock in to it here.": "Cuando haya un trabajo abierto, podrás marcar entrada aquí.",
    "Job to clock in to": "Trabajo al que entras", "Clock in": "Marcar entrada", "Unpaid break (minutes)": "Descanso sin pago (minutos)",
    "Switch": "Cambiar", "No time for this person this week.": "Esta persona no tiene horas esta semana.", "No time this week.": "No hay horas esta semana.",
    "You have no time this week.": "No tienes horas esta semana.", "Show time for": "Ver horas de", "Download": "Descargar", "Add time": "Agregar horas",
    "Totals": "Totales", "Your totals": "Tus totales", "Person": "Persona", "Regular": "Normales", "Overtime": "Extra", "Double": "Dobles",
    // Location at clock in and out (location.js)
    "Finding your location…": "Buscando tu ubicación…", "Your location at clock in and out": "Tu ubicación al marcar entrada y salida",
    "Only at that moment. Your location is never tracked during the day.": "Solo en ese momento. Tu ubicación nunca se sigue durante el día.",
    "The office sees it with your time, to check you were at the job.": "La oficina la ve con tus horas, para confirmar que estabas en el trabajo.",
    "Your phone will ask to share your location. If you say no, you can still clock in; the office sees “No location”.":
      "Tu teléfono te pedirá compartir tu ubicación. Si dices que no, puedes marcar entrada de todos modos; la oficina verá “Sin ubicación”.",
    "Clock in without location": "Marcar sin ubicación", "OK, continue": "De acuerdo, continuar",
    "Not at the job": "No está en el trabajo", "They said no to sharing their location": "Dijo que no a compartir su ubicación",
    "Their phone couldn’t find its location": "Su teléfono no pudo encontrar su ubicación",
    "Job site pin": "Ubicación del trabajo", "See it on a map": "Verla en el mapa",
    "Clock-ins more than a quarter mile from the pin are flagged on the timesheet.": "Las entradas a más de 400 metros de la ubicación se marcan en la hoja de horas.",
    "Set where the job is, so the timesheet can show whether people clocked in at the job.": "Marca dónde está el trabajo, para que la hoja de horas muestre si la gente marcó entrada en el trabajo.",
    "Move it to where I am": "Moverla a donde estoy", "I’m at the job: use my location": "Estoy en el trabajo: usar mi ubicación",
    "Use the last clock-in here": "Usar la última entrada aquí", "Enter it": "Escribirla", "Save": "Guardar",
    "Your browser isn’t allowed to share your location. Allow it in the browser’s settings, or enter the spot instead.":
      "Tu navegador no tiene permiso para compartir tu ubicación. Permítelo en la configuración del navegador, o escribe el lugar.",
    "Your phone couldn’t find its location. Try again outside, or enter the spot instead.": "Tu teléfono no pudo encontrar su ubicación. Inténtalo afuera, o escribe el lugar.",
    "Nobody has clocked in here with a location in the last 2 months.": "Nadie ha marcado entrada aquí con ubicación en los últimos 2 meses.",
    "Enter the job site": "Escribe la ubicación del trabajo",
    "Paste a Google Maps link to the spot, or its latitude and longitude, like 32.6767, -117.1009. In Google Maps, press and hold the spot to see them.":
      "Pega un enlace de Google Maps al lugar, o su latitud y longitud, como 32.6767, -117.1009. En Google Maps, mantén presionado el lugar para verlas.",
    "Link or latitude, longitude": "Enlace o latitud, longitud",
    "That doesn’t look like a Google Maps link or a latitude and longitude.": "Eso no parece un enlace de Google Maps ni una latitud y longitud.",
    "Location at clock in and out": "Ubicación al marcar entrada y salida",
    "Record where phones are when people clock in, clock out or switch jobs": "Guardar dónde están los teléfonos cuando la gente marca entrada, salida o cambia de trabajo",
    "Only at that moment, never during the day. Each person sees a notice the first time and can still clock in if they say no. The timesheet shows each spot and flags clock-ins more than a quarter mile from the job site pin (set on each job). In California, tell your crew in writing that you do this; have your lawyer check the wording.":
      "Solo en ese momento, nunca durante el día. Cada persona ve un aviso la primera vez y puede marcar entrada aunque diga que no. La hoja de horas muestra cada lugar y marca las entradas a más de 400 metros de la ubicación del trabajo (se pone en cada trabajo). En California, avísale a tu equipo por escrito que hacen esto; que su abogado revise el texto.",
    "Only the owner can change this.": "Solo el dueño puede cambiar esto.",
    "That location isn't valid.": "Esa ubicación no es válida.", "Only the owner can turn location on or off.": "Solo el dueño puede activar o desactivar la ubicación.",
    "turned on location at clock in and out": "activó la ubicación al marcar entrada y salida", "turned off location at clock in and out": "desactivó la ubicación al marcar entrada y salida",
    "set the job site pin": "marcó la ubicación del trabajo", "removed the job site pin": "quitó la ubicación del trabajo",
    // Moving data in and out (datamove.js)
    "Move your data": "Mueve tus datos", "Import jobs": "Importar trabajos", "Import clients": "Importar clientes",
    "Import": "Importar", "Importing…": "Importando…", "Checking…": "Revisando…", "(none)": "(ninguna)",
    "City": "Ciudad", "State": "Estado", "Job status": "Estado del trabajo", "ZIP": "Código postal", "Client name": "Nombre del cliente",
    "Client email": "Correo del cliente", "Client phone": "Teléfono del cliente", "First name": "Nombre", "Last name": "Apellido",
    "Download everything": "Descargar todo", "Getting your data ready…": "Preparando tus datos…",
    "Choose Excel or CSV file": "Elegir archivo de Excel o CSV",
    "Coming from Buildertrend or a spreadsheet? Export your jobs or customer contacts to Excel there, then bring them in here. Rows already in BuildFree are skipped, so it's safe to import the same file again.":
      "¿Vienes de Buildertrend o de una hoja de cálculo? Exporta ahí tus trabajos o contactos de clientes a Excel y tráelos aquí. Las filas que ya están en BuildFree se saltan, así que puedes importar el mismo archivo otra vez sin problema.",
    "Download everything: all your jobs, clients, logs, time, estimates and invoices as spreadsheets and data files, plus every photo and file, in one ZIP. It's your data; take it anywhere.":
      "Descargar todo: todos tus trabajos, clientes, reportes, horas, presupuestos y facturas como hojas de cálculo y archivos de datos, más cada foto y archivo, en un ZIP. Son tus datos; llévalos a donde quieras.",
    "Coming from Buildertrend or a spreadsheet? Import your jobs": "¿Vienes de Buildertrend o de una hoja de cálculo? Importa tus trabajos",
    "In Buildertrend, open your Jobs list and export it to Excel. Any spreadsheet with a job name column works too. Clients in the file are added or matched by email and name.":
      "En Buildertrend, abre tu lista de trabajos y expórtala a Excel. También sirve cualquier hoja de cálculo con una columna de nombre del trabajo. Los clientes del archivo se agregan o se buscan por correo y nombre.",
    "In Buildertrend, open Customer Contacts and export it to Excel (add the Email column to the view first). Any spreadsheet with a name column works too.":
      "En Buildertrend, abre los contactos de clientes y expórtalos a Excel (primero agrega la columna de correo a la vista). También sirve cualquier hoja de cálculo con una columna de nombre.",
    "Match the columns. We guessed from the column names; change any that are wrong.": "Empareja las columnas. Las adivinamos por sus nombres; cambia las que estén mal.",
    "Pick the column with the job name.": "Elige la columna con el nombre del trabajo.", "Pick the column with the client name.": "Elige la columna con el nombre del cliente.",
    "That file has no rows under its column names.": "Ese archivo no tiene filas debajo de los nombres de las columnas.",
    "That's an old Excel file (.xls). Open it in Excel and save it as .xlsx or .csv, then try again.": "Ese es un archivo de Excel antiguo (.xls). Ábrelo en Excel, guárdalo como .xlsx o .csv e inténtalo de nuevo.",
    "That Excel file looks damaged. Try saving it again, or as .csv.": "Ese archivo de Excel parece dañado. Intenta guardarlo de nuevo, o como .csv.",
    "Couldn't find a sheet in that Excel file.": "No se encontró ninguna hoja en ese archivo de Excel.",
    "There are no rows to import.": "No hay filas para importar.", "Only the owner can download all of the company's data.": "Solo el dueño puede descargar todos los datos de la empresa.",
    "Only the owner or office staff can import.": "Solo el dueño o la oficina pueden importar.",
    "Someone added a job at the same time. Try the import again; jobs already in BuildFree are skipped.": "Alguien agregó un trabajo al mismo tiempo. Vuelve a importar; los trabajos que ya están en BuildFree se saltan.",
    "No job name": "Sin nombre de trabajo", "No client name": "Sin nombre de cliente", "Already in BuildFree": "Ya está en BuildFree", "In the file twice": "Está dos veces en el archivo",
    "Job name is too long": "El nombre del trabajo es demasiado largo", "Address is too long": "La dirección es demasiado larga",
    "The start date isn't a date": "La fecha de inicio no es una fecha", "The end date isn't a date": "La fecha de fin no es una fecha",
    "The end date is before the start date": "La fecha de fin es antes de la de inicio",
    "Client email or phone without a client name": "Correo o teléfono del cliente sin nombre de cliente", "Client name is too long": "El nombre del cliente es demasiado largo",
    "The client email doesn't look right": "El correo del cliente no parece correcto", "Client phone is too long": "El teléfono del cliente es demasiado largo",
    "downloaded all of the company's data": "descargó todos los datos de la empresa",
    // Job files (files.js)
    "Files": "Archivos", "Upload files": "Subir archivos", "Plans": "Planos", "Permits": "Permisos", "Contracts": "Contratos",
    "Office only": "Solo oficina", "Choose files": "Elegir archivos", "Edit file": "Editar archivo",
    "Choose at least one file.": "Elige al menos un archivo.",
    "No files yet. Keep plans, permits, contracts and other paperwork here.": "Todavía no hay archivos. Guarda aquí planos, permisos, contratos y otros papeles.",
    "No files shared with you yet.": "Todavía no hay archivos compartidos contigo.",
    "Field crew on this job can see it": "El personal de campo de este trabajo puede verlo",
    "PDF, photos, Word, Excel, PowerPoint, CSV, text, DWG/DXF drawings or ZIP, up to 25 MB each.": "PDF, fotos, Word, Excel, PowerPoint, CSV, texto, dibujos DWG/DXF o ZIP, hasta 25 MB cada uno.",
    "Notes (optional, for all of them)": "Notas (opcional, para todos)",
    "That file is gone.": "Ese archivo ya no existe.", "Couldn't get the file. Try again.": "No se pudo obtener el archivo. Inténtalo de nuevo.",
    "Upload up to 10 files at a time.": "Sube hasta 10 archivos a la vez.",
    "That upload is too large. Try fewer files at a time.": "Eso es demasiado para una sola subida. Intenta con menos archivos a la vez.",
    "Only the owner or office staff can add or change job files.": "Solo el dueño o la oficina pueden agregar o cambiar archivos del trabajo.",
    "File name is too long.": "El nombre del archivo es demasiado largo.",
    // What field crew see, and the job's crew
    "My jobs": "Mis trabajos", "Account": "Cuenta", "Crew": "Cuadrilla", "Add crew": "Agregar cuadrilla",
    "You're not on any jobs yet.": "Todavía no estás en ningún trabajo.",
    "Where you're going this week, your time clock and your to-dos.": "A dónde vas esta semana, tu reloj y tus pendientes.",
    "You're not on any jobs yet. When the office adds you to a job, it shows up here.": "Todavía no estás en ningún trabajo. Cuando la oficina te agregue a un trabajo, aparecerá aquí.",
    "No field crew on your team yet. Invite them from the Team tab.": "Todavía no hay personal de campo en tu equipo. Invítalos desde la pestaña Equipo.",
    "Field crew only see the jobs they're on (or have work scheduled on).": "El personal de campo solo ve los trabajos en los que está (o donde tiene trabajo programado).",
    "A crew member wasn't found on your team.": "No se encontró a alguien de la cuadrilla en tu equipo.",
    "A job can have up to 100 crew members.": "Un trabajo puede tener hasta 100 personas en la cuadrilla.",
    // The job's "at a glance" row (summary.js)
    "Time to approve": "Horas por aprobar", "Waiting on customer": "Esperando al cliente", "Owed": "Por cobrar",
    "Nobody right now": "Nadie ahora", "None due yet": "Ninguno vence aún", "All caught up": "Todo al día",
    "Nothing scheduled": "Nada programado", "Now": "Ahora", "All approved": "Todo aprobado",
    "Nothing waiting": "Nada pendiente", "None past due": "Nada vencido", "Nothing owed": "Nada por cobrar",
    "Untitled": "Sin título",
    "On the clock": "Trabajando", "All": "Todos", "Approve": "Aprobar", "Unapprove": "Quitar aprobación",
    "Overtime follows California’s rules: over 8 hours a day or 40 a week is overtime, over 12 hours a day is double time. Have payroll check special cases, like a 7th day in a row.": "Las horas extra siguen las reglas de California: más de 8 horas al día o 40 a la semana son extra, y más de 12 horas al día son dobles. Que nómina revise casos especiales, como un 7.º día seguido.",
    "Your shifts": "Tus turnos", "Over 8 h": "Más de 8 h", "Delete this time": "Borrar estas horas", "Hours by job": "Horas por trabajo",
    "Edit time": "Editar horas", "Who": "Quién", "Day": "Día", "Leave clock out blank to keep them on the clock.": "Deja la salida en blanco para que siga trabajando.",
    "Enter the day and the clock-in time.": "Escribe el día y la hora de entrada.",
    "That’s over 12 hours. If you forgot to clock out, clock out now and tell the office when you really stopped so they can fix your time.": "Ya son más de 12 horas. Si se te olvidó marcar salida, márcala ahora y avisa a la oficina a qué hora paraste de verdad para que corrijan tus horas.",
    "Over 12 h": "Más de 12 h", "They may have forgotten to clock out": "Puede que se le haya olvidado marcar salida",

    // QuickBooks export
    "QuickBooks": "QuickBooks", "From": "Desde", "To": "Hasta", "Customers": "Clientes",
    "Download files for QuickBooks Online, then import them there (Settings, Import data): customers first, then invoices. To keep BuildFree’s invoice numbers, turn on Custom transaction numbers in QuickBooks first.": "Descarga los archivos para QuickBooks Online y luego impórtalos allá (Configuración, Importar datos): primero los clientes y después las facturas. Para conservar los números de factura de BuildFree, activa primero los números de transacción personalizados en QuickBooks.",
    "Invoices are the sent ones issued on those days (not drafts or void ones), up to 100 at a time. QuickBooks can’t import payments, so the payments file is a list to go by when you record them (New, Receive payment).": "Las facturas son las enviadas con fecha en esos días (no borradores ni anuladas), hasta 100 a la vez. QuickBooks no puede importar pagos, así que el archivo de pagos es una lista para guiarte al registrarlos (Nuevo, Recibir pago).",
    "Pick up to 366 days at a time.": "Elige hasta 366 días a la vez.",

    // Customer portal (office side)
    "Make a new link? The link you sent before will stop working.": "¿Crear un enlace nuevo? El enlace que mandaste antes dejará de funcionar.",
    "Customer portal": "Portal del cliente",
    "Give your customer a private page for this job: progress, schedule, photos, invoices, and estimates and change orders they can approve online. No account needed.": "Dale a tu cliente una página privada de este trabajo: avance, calendario, fotos, facturas, y estimados y órdenes de cambio que puede aprobar en línea. No necesita cuenta.",
    "Share daily logs and photos": "Compartir reportes diarios y fotos", "Turn on and get link": "Activar y obtener enlace", "On": "Activado",
    "Your customer hasn’t opened it yet.": "Tu cliente todavía no lo ha abierto.",
    "Your customer sees sent estimates, change orders and invoices (never drafts, costs or markup) and can approve or decline estimates and change orders. Lost the link? Make a new one; the old one stops working.": "Tu cliente ve los estimados, órdenes de cambio y facturas enviados (nunca borradores, costos ni recargos) y puede aprobar o rechazar estimados y órdenes de cambio. ¿Perdiste el enlace? Crea uno nuevo; el anterior deja de funcionar.",
    "Make a new link": "Crear enlace nuevo", "Turn off the customer portal? The link stops working right away.": "¿Desactivar el portal del cliente? El enlace deja de funcionar de inmediato.",
    "Turn off": "Desactivar", "Copied.": "Copiado.", "Couldn’t copy. Select the link and copy it yourself.": "No se pudo copiar. Selecciona el enlace y cópialo tú.",
    "Customer portal link": "Enlace del portal del cliente", "Send this link to your customer": "Manda este enlace a tu cliente",
    "Anyone with the link can see this job’s portal, so send it only to your customer. Copy it now: for safety it isn’t shown again.": "Cualquiera con el enlace puede ver el portal de este trabajo, así que mándalo solo a tu cliente. Cópialo ahora: por seguridad no se vuelve a mostrar.",
    "Copy message": "Copiar mensaje", "Text": "Mensaje", "Open": "Abrir",

    // Customer portal (customer side)
    "This link isn’t complete": "Este enlace está incompleto",
    "Open the full link your contractor sent you. If it still doesn’t work, ask them for a new one.": "Abre el enlace completo que te mandó tu contratista. Si sigue sin funcionar, pídele uno nuevo.",
    "This link doesn’t work anymore": "Este enlace ya no funciona", "Couldn’t load your project": "No se pudo cargar tu proyecto",
    "Your project": "Tu proyecto", "Loading your project…": "Cargando tu proyecto…", "1 item needs your answer": "1 documento espera tu respuesta", "Review and approve or decline": "Revisar y aprobar o rechazar",
    "Estimates and change orders": "Estimados y órdenes de cambio", "Invoices": "Facturas",
    "This private page is just for you. Please don’t share the link.": "Esta página privada es solo para ti. Por favor no compartas el enlace.",
    "Project cost": "Costo del proyecto", "Original contract": "Contrato original", "Approved changes": "Cambios aprobados",
    "Added to schedule": "Agregado al calendario", "Updates from the job site": "Novedades de la obra", "Job site photo": "Foto de la obra",
    "No updates yet. Notes and photos from the job site will show up here.": "Todavía no hay novedades. Las notas y fotos de la obra aparecerán aquí.",
    "Reload": "Volver a cargar", "Your full name": "Tu nombre completo", "Back": "Atrás", "What would you like changed? (optional)": "¿Qué te gustaría cambiar? (opcional)",
    "· Done": "· Listo", "· Happening now": "· En curso ahora", "Decline": "Rechazar", "Payment": "Pago",

    // Messages from the API
    "Too many tries. Wait a minute and try again.": "Demasiados intentos. Espera un minuto e inténtalo otra vez.",
    "Only the owner or office staff can do that.": "Solo el dueño o el personal de oficina puede hacer eso.",
    "Only the owner can manage the team.": "Solo el dueño puede administrar el equipo.",
    "Client name is required.": "Falta el nombre del cliente.", "Client name is too long.": "El nombre del cliente es demasiado largo.",
    "That email address doesn't look right.": "Ese correo no parece correcto.", "Phone number is too long.": "El teléfono es demasiado largo.",
    "Job name is required.": "Falta el nombre del trabajo.", "Job name is too long.": "El nombre del trabajo es demasiado largo.",
    "Address is too long.": "La dirección es demasiado larga.", "End date can't be before the start date.": "La fecha de fin no puede ser antes de la de inicio.",
    "Job number must be between 1 and 9,999,999.": "El número de trabajo debe estar entre 1 y 9,999,999.",
    "A job can have up to 20 project managers.": "Un trabajo puede tener hasta 20 gerentes de proyecto.", "Client not found.": "No se encontró el cliente.",
    "A project manager wasn't found on your team.": "Un gerente de proyecto no está en tu equipo.",
    "Company name and your name are required.": "Faltan el nombre de la empresa y tu nombre.", "Enter a valid email address.": "Escribe un correo válido.",
    "That email is already registered.": "Ese correo ya está registrado.",
    "This job has an approved estimate or change order, or invoices that went out, so it can't be deleted. Mark it Complete instead, so its records are kept.": "Este trabajo tiene un estimado u orden de cambio aprobado, o facturas enviadas, así que no se puede borrar. Márcalo como Terminado para conservar sus registros.",
    "Write a note for the log.": "Escribe una nota para el reporte.", "Log notes are too long.": "Las notas del reporte son demasiado largas.",
    "Crew count must be between 0 and 1,000.": "El personal debe estar entre 0 y 1,000.",
    "Field crew can only edit their own daily logs.": "El personal de campo solo puede editar sus propios reportes diarios.",
    "Field crew can only delete their own daily logs.": "El personal de campo solo puede borrar sus propios reportes diarios.",
    "Choose at least one photo.": "Elige al menos una foto.", "Caption is too long.": "La descripción es demasiado larga.",
    "That upload is too large. Try fewer photos at a time.": "Lo que subiste es demasiado grande. Prueba con menos fotos a la vez.",
    "That upload is too large. Try fewer or smaller photos.": "Lo que subiste es demasiado grande. Prueba con menos fotos o más pequeñas.",
    "Field crew can only change their own photos.": "El personal de campo solo puede cambiar sus propias fotos.",
    "Field crew can only delete their own photos.": "El personal de campo solo puede borrar sus propias fotos.",
    "To-do text is required.": "Escribe el pendiente.", "To-do text is too long.": "El pendiente es demasiado largo.",
    "Enter the person's name.": "Escribe el nombre de la persona.", "Unknown role.": "Rol desconocido.",
    "Someone with that email already has a BuildFree account.": "Alguien con ese correo ya tiene cuenta en BuildFree.",
    "The company needs at least one owner.": "La empresa necesita al menos un dueño.",
    "To change your own password, use Change password on the Team page.": "Para cambiar tu propia contraseña, usa Cambiar contraseña en la página Equipo.",
    "You can't remove yourself.": "No puedes quitarte a ti mismo.",
    "This invite link is invalid or has expired. Ask for a new one.": "Este enlace de invitación no es válido o ya venció. Pide uno nuevo.",
    "The invite code is missing.": "Falta el código de invitación.", "Your current password isn't right.": "Tu contraseña actual no es correcta.",
    "Password is too long (72 characters at most).": "La contraseña es demasiado larga (72 caracteres como máximo).",
    "Password must be at least 8 characters.": "La contraseña debe tener al menos 8 caracteres.",
    "Something went wrong on our side. Try again, and if it keeps happening, let us know.": "Algo falló de nuestro lado. Inténtalo otra vez y, si sigue pasando, avísanos.",
    "The request couldn't be read. Check the fields and try again.": "No se pudo leer la solicitud. Revisa los campos e inténtalo otra vez.",
    "This reset link is invalid, expired or already used. Ask your company's owner for a new one.": "Este enlace para restablecer no es válido, ya venció o ya se usó. Pídele uno nuevo al dueño de tu empresa.",
    "The database can't be reached.": "No se puede conectar con la base de datos.", "Unknown status.": "Estado desconocido.",
    "Title is too long.": "El título es demasiado largo.", "Notes are too long.": "Las notas son demasiado largas.",
    "Markup must be between 0% and 500%.": "El recargo debe estar entre 0% y 500%.", "Tax rate must be between 0% and 20%.": "El impuesto debe estar entre 0% y 20%.",
    "Add at least one line item.": "Agrega al menos una línea.", "Days added must be between -365 and 3,650.": "Los días agregados deben estar entre -365 y 3,650.",
    "Only the owner or office staff can see estimates and change orders.": "Solo el dueño o el personal de oficina puede ver estimados y órdenes de cambio.",
    "This invoice has payments, so it can't be changed. Delete the payments first if they were a mistake.": "Esta factura tiene pagos, así que no se puede cambiar. Borra primero los pagos si fueron un error.",
    "This invoice is void, so it can't be changed.": "Esta factura está anulada, así que no se puede cambiar.",
    "This invoice has payments, so it has to stay sent. Delete the payments first if they were a mistake.": "Esta factura tiene pagos, así que debe seguir como enviada. Borra primero los pagos si fueron un error.",
    "This invoice has payments, so it can't be deleted. Void it or delete the payments first.": "Esta factura tiene pagos, así que no se puede borrar. Anúlala o borra primero los pagos.",
    "This invoice was sent, so it can't be deleted. Void it instead, so there's a record of it.": "Esta factura ya se envió, así que no se puede borrar. Anúlala para que quede registro.",
    "This invoice is void, so it can't take payments.": "Esta factura está anulada, así que no acepta pagos.", "Enter the amount received.": "Escribe el importe recibido.",
    "Unknown payment method.": "Forma de pago desconocida.", "Reference is too long.": "La referencia es demasiado larga.",
    "Give the invoice a title.": "Ponle un título a la factura.", "The due date can't be before the invoice date.": "La fecha límite no puede ser antes de la fecha de la factura.",
    "Add at least one line.": "Agrega al menos una línea.", "The invoice total has to be more than $0.": "El total de la factura debe ser mayor a $0.",
    "Only the owner or office staff can see invoices and payments.": "Solo el dueño o el personal de oficina puede ver facturas y pagos.",
    "The customer portal is off for this job. Turn it on first.": "El portal del cliente está desactivado para este trabajo. Actívalo primero.",
    "Type your full name.": "Escribe tu nombre completo.", "Name is too long.": "El nombre es demasiado largo.", "Note is too long.": "La nota es demasiado larga.",
    "This link doesn't work anymore. Ask your contractor for a new one.": "Este enlace ya no funciona. Pídele uno nuevo a tu contratista.",
    "Only the owner or office staff can manage the customer portal.": "Solo el dueño o el personal de oficina puede administrar el portal del cliente.",
    "\"to\" can't be before \"from\".": "La fecha final no puede ser antes de la inicial.", "Pick at least one workday.": "Elige al menos un día laboral.",
    "Workdays go from 0 (Sunday) to 6 (Saturday).": "Los días laborales van de 0 (domingo) a 6 (sábado).", "Every day off needs a date.": "Cada día libre necesita una fecha.",
    "A day off's name is too long.": "El nombre de un día libre es demasiado largo.", "A date is listed twice.": "Hay una fecha repetida.",
    "Give the schedule item a name.": "Ponle un nombre a la actividad.", "The name is too long.": "El nombre es demasiado largo.",
    "Pick a start date.": "Elige una fecha de inicio.", "The end date can't be before the start date.": "La fecha de fin no puede ser antes de la de inicio.",
    "A schedule item can run up to about 3 years.": "Una actividad puede durar hasta unos 3 años.",
    "Someone you assigned isn't on your team.": "Alguien que asignaste no está en tu equipo.",
    "Only the owner or office staff can change the schedule.": "Solo el dueño o el personal de oficina puede cambiar el calendario.",
    "You're not clocked in.": "No has marcado entrada.", "You're not clocked in. Clock in instead.": "No has marcado entrada. Marca entrada.",
    "You're already clocked in to that job.": "Ya marcaste entrada en ese trabajo.", "You're already clocked in.": "Ya marcaste entrada.",
    "Pick the time to approve.": "Elige las horas que vas a aprobar.", "Some of that time wasn't found.": "No se encontraron algunas de esas horas.",
    "Time that's still on the clock can't be approved yet.": "Las horas de alguien que sigue trabajando todavía no se pueden aprobar.",
    "Pick the job you're working on.": "Elige el trabajo en el que estás.", "That job wasn't found.": "No se encontró ese trabajo.",
    "The break can't be negative.": "El descanso no puede ser negativo.", "The break is longer than the time worked.": "El descanso es más largo que el tiempo trabajado.",
    "Pick who worked.": "Elige quién trabajó.", "That person isn't on your team.": "Esa persona no está en tu equipo.", "Pick the job.": "Elige el trabajo.",
    "Enter when they clocked in.": "Escribe a qué hora entró.", "Enter when they clocked out.": "Escribe a qué hora salió.",
    "Time can't be in the future.": "Las horas no pueden ser en el futuro.", "Clock out has to be after clock in.": "La salida tiene que ser después de la entrada.",
    "This time is approved. Unapprove it before changing it.": "Estas horas están aprobadas. Quita la aprobación antes de cambiarlas.",
    "Invalid photo key.": "Foto no válida.",

    // Activity feed (fixed lines)
    "created the job": "creó el trabajo", "updated the job details": "actualizó los datos del trabajo", "deleted the job": "borró el trabajo",
    "removed a photo caption": "quitó la descripción de una foto", "deleted a photo": "borró una foto", "joined the team": "se unió al equipo",
    "updated the work calendar": "actualizó el calendario laboral", "clocked in": "marcó entrada",
    "turned on the customer portal": "activó el portal del cliente", "turned off the customer portal": "desactivó el portal del cliente",
    "made a new customer portal link (the old one stopped working)": "creó un enlace nuevo del portal del cliente (el anterior dejó de funcionar)"
  };

  /* ---------- Phrases with names, numbers or dates in them ---------- */
  const DAYS = { Sun: "dom", Mon: "lun", Tue: "mar", Wed: "mié", Thu: "jue", Fri: "vie", Sat: "sáb" };
  const MONTHS = { Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", May: "may", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sept", Oct: "oct", Nov: "nov", Dec: "dic" };
  // The API writes days as "Mon, Dec 7"; in Spanish, "lun, 7 de dic".
  const day = (s) => s.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g,
    (_, d, m, n) => DAYS[d] + ", " + n + " de " + MONTHS[m]);
  const word = (s) => ES[s] || s;
  const kind = (s) => ({ "estimate": "el estimado", "change order": "la orden de cambio" })[s] || s;
  const status = (s) => ({ draft: "borrador", sent: "enviado", approved: "aprobado", declined: "rechazado", void: "anulada" })[s] || s;
  const doc = (k, n, title) => (k === "change order" ? "la orden de cambio #" : k === "invoice" ? "la factura #" : "el estimado #") + n + (title ? " · " + title : "");
  const plural = (n, one, many) => n + " " + (n === "1" ? one : many);

  const PATTERNS = [
    // The job's "at a glance" row (summary.js)
    [/^(\d+) past due$/, (m) => m[1] + " vencido" + (m[1] === "1" ? "" : "s")],
    [/^(\d+) due today$/, (m) => m[1] + " vence" + (m[1] === "1" ? "" : "n") + " hoy"],
    [/^(\d+) behind schedule$/, (m) => m[1] + " atrasado" + (m[1] === "1" ? "" : "s")],
    [/^1 shift in the last 2 weeks$/, () => "1 turno en las últimas 2 semanas"],
    [/^(\d+) shifts in the last 2 weeks$/, (m) => m[1] + " turnos en las últimas 2 semanas"],
    [/^1 invoice past due$/, () => "1 factura vencida"],
    [/^(\d+) invoices past due$/, (m) => m[1] + " facturas vencidas"],
    // Signing in and the team
    [/^Join (.+)$/, (m) => "Únete a " + m[1]],
    [/^You’re invited as (Owner|Office|Field)\. (.+)$/, (m) => "Te invitan como " + word(m[1]) + ". " + word(m[2])],
    [/^For (.+?)( at (.+))?\. You’ll be logged out everywhere else\.$/, (m) => "Para " + m[1] + (m[3] ? " de " + m[3] : "") + ". Se cerrará tu sesión en todos los demás lugares."],
    [/^Something went wrong \((\d+)\)\.$/, (m) => "Algo falló (" + m[1] + ")."],
    [/^Role for (.+)$/, (m) => "Rol de " + m[1]],
    [/^Remove (.+) from the team\? They can’t log in anymore\. Their daily logs, photos and time stay\.$/, (m) => "¿Quitar a " + m[1] + " del equipo? Ya no podrá iniciar sesión. Sus reportes diarios, fotos y horas se conservan."],
    [/^Waiting to join \((\d+)\)$/, (m) => "Esperando unirse (" + m[1] + ")"],
    [/^(Owner|Office|Field) · until (.+)$/, (m) => word(m[1]) + " · hasta el " + m[2]],
    [/^Cancel the invite for (.+)\? Their link stops working\.$/, (m) => "¿Cancelar la invitación de " + m[1] + "? Su enlace deja de funcionar."],
    [/^(Owner|Office|Field) — (.+)$/, (m) => word(m[1]) + " — " + word(m[2])],
    [/^Send this link to (.+)$/, (m) => "Manda este enlace a " + m[1]],
    [/^Invite sent to (.+)$/, (m) => "Invitación enviada a " + m[1]],
    [/^We emailed the link to (.+?)\. You can also text it\. It works once and expires in 7 days\. You won’t see this link again, but you can make a new one from the Team page\.$/, (m) => "Le mandamos el enlace por correo a " + m[1] + ". También puedes mandárselo por mensaje. Sirve una sola vez y vence en 7 días. No volverás a ver este enlace, pero puedes crear otro desde la página Equipo."],
    [/^Text or email it to (.+?)\. It works once and expires in 7 days\. You won’t see this link again, but you can make a new one from the Team page\.$/, (m) => "Mándaselo a " + m[1] + " por mensaje o correo. Sirve una sola vez y vence en 7 días. No volverás a ver este enlace, pero puedes crear otro desde la página Equipo."],
    [/^Text or email it to (.+?)\. It works once and expires in 24 hours\. Their current password keeps working until they use it\.$/, (m) => "Mándaselo a " + m[1] + " por mensaje o correo. Sirve una sola vez y vence en 24 horas. Su contraseña actual sigue funcionando hasta que lo use."],
    [/^Reset link for (.+)$/, (m) => "Enlace para restablecer de " + m[1]],
    [/^Leave the job number blank to use (\d+)\.$/, (m) => "Deja el número en blanco para usar el " + m[1] + "."],

    // Jobs, lists and counts
    [/^(\d+) jobs? found$/, (m) => plural(m[1], "trabajo encontrado", "trabajos encontrados")],
    [/^(\d+) open jobs? you manage$/, (m) => plural(m[1], "trabajo abierto que administras", "trabajos abiertos que administras")],
    [/^(\d+) open jobs?$/, (m) => plural(m[1], "trabajo abierto", "trabajos abiertos")],
    [/^(\d+) jobs?$/, (m) => plural(m[1], "trabajo", "trabajos")],
    [/^(\d+) (planning|active|on hold|complete) jobs?$/, (m) => plural(m[1], "trabajo", "trabajos") + " · " + word(m[2][0].toUpperCase() + m[2].slice(1)).toLowerCase()],
    [/^(Planning|Active|On hold|Complete) · (.+)$/, (m) => word(m[1]) + " · " + m[2]],
    [/^· (.+) · (\d+) on site$/, (m) => "· " + m[1] + " · " + m[2] + " en la obra"],
    [/^(.+) · (\d+) photos?$/, (m) => m[1] + " · " + plural(m[2], "foto", "fotos")],
    [/^Sort: (.+)$/, (m) => "Orden: " + word(m[1])],
    [/^Delete to-do: (.+)$/, (m) => "Borrar pendiente: " + m[1]],
    [/^· due (.+)$/, (m) => "· vence " + m[1]],
    [/^Past due \((\d+)\)$/, (m) => "Atrasados (" + m[1] + ")"], [/^Due today \((\d+)\)$/, (m) => "Para hoy (" + m[1] + ")"],
    [/^Upcoming and no date \((\d+)\)$/, (m) => "Próximos y sin fecha (" + m[1] + ")"],
    [/^Day (\d+) of (\d+)$/, (m) => "Día " + m[1] + " de " + m[2]],
    [/^(.+) · Day (\d+) of (\d+)$/, (m) => m[1] + " · Día " + m[2] + " de " + m[3]],
    [/^· (\d+) workdays?$/, (m) => "· " + plural(m[1], "día laboral", "días laborales")],
    [/^· Late$/, () => "· Atrasado"],
    [/^Done: (.+)$/, (m) => "Listo: " + m[1]],
    [/^Take “(.+)” off the schedule\?$/, (m) => "¿Quitar “" + m[1] + "” del calendario?"],
    [/^(\d+) min ago$/, (m) => "hace " + m[1] + " min"],
    [/^Today, (.+)$/, (m) => "Hoy, " + m[1]], [/^Yesterday, (.+)$/, (m) => "Ayer, " + m[1]],
    [/^Added by (.+)$/, (m) => "Agregada por " + m[1]],
    [/^(\d+) of (\d+)$/, (m) => m[1] + " de " + m[2]],
    [/^(\d+) photos? ready$/, (m) => plural(m[1], "foto lista", "fotos listas")],
    [/^Upload to (.+)$/, (m) => "Subir a " + m[1]],
    [/^(\d+) chosen$/, (m) => m[1] + (m[1] === "1" ? " elegida" : " elegidas")],
    [/^Move (\d+) photos?$/, (m) => "Mover " + plural(m[1], "foto", "fotos")],
    [/^No photos in (.+) yet\. Use Upload to add them\.$/, (m) => "Todavía no hay fotos en " + m[1] + ". Usa Subir para agregarlas."],
    [/^Uploading (\d+) of (\d+)…$/, (m) => "Subiendo " + m[1] + " de " + m[2] + "…"],
    [/^Folder: (.+)$/, (m) => "Carpeta: " + m[1]],
    [/^A job can hold up to (\d+) photos\.$/, (m) => "Un trabajo puede tener hasta " + m[1] + " fotos."],
    // Location at clock in and out (location.js)
    [/^(.+) records where your phone is when you clock in, clock out or switch jobs\.$/, (m) => (m[1] === "Your company" ? "Tu empresa" : m[1]) + " guarda dónde está tu teléfono cuando marcas entrada, salida o cambias de trabajo."],
    [/^(In|Out): see map$/, (m) => (m[1] === "In" ? "Entrada" : "Salida") + ": ver mapa"],
    [/^(In|Out): at the job$/, (m) => (m[1] === "In" ? "Entrada" : "Salida") + ": en el trabajo"],
    [/^(In|Out): (.+) from the job$/, (m) => (m[1] === "In" ? "Entrada" : "Salida") + ": a " + m[2] + " del trabajo"],
    [/^(In|Out): no location$/, (m) => (m[1] === "In" ? "Entrada" : "Salida") + ": sin ubicación"],
    [/^Clocked in (.+) from the job$/, (m) => "Marcó entrada a " + m[1] + " del trabajo"],
    [/^Accurate to about (.+)$/, (m) => "Precisión de unos " + m[1]],
    [/^Your location is only accurate to about (.+)\. Try again outside, or enter the spot instead\.$/, (m) => "Tu ubicación solo tiene una precisión de unos " + m[1] + ". Inténtalo afuera, o escribe el lugar."],
    // Moving data in and out (datamove.js)
    [/^Import (\d+) jobs?$/, (m) => "Importar " + plural(m[1], "trabajo", "trabajos")],
    [/^Import (\d+) clients?$/, (m) => "Importar " + plural(m[1], "cliente", "clientes")],
    [/^(\d+) jobs? will be added$/, (m) => plural(m[1], "trabajo se agregará", "trabajos se agregarán")],
    [/^(\d+) clients? will be added$/, (m) => plural(m[1], "cliente se agregará", "clientes se agregarán")],
    [/^(\d+) jobs? added$/, (m) => plural(m[1], "trabajo agregado", "trabajos agregados")],
    [/^(\d+) clients? added$/, (m) => plural(m[1], "cliente agregado", "clientes agregados")],
    [/^\(and 1 new client\)\.$/, () => "(y 1 cliente nuevo)."],
    [/^\(and (\d+) new clients\)\.$/, (m) => "(y " + m[1] + " clientes nuevos)."],
    [/^(\d+) rows? skipped:$/, (m) => plural(m[1], "fila saltada:", "filas saltadas:")],
    [/^Row (\d+)$/, (m) => "Fila " + m[1]],
    [/^First 5 of (\d+) rows\.$/, (m) => "Primeras 5 de " + m[1] + " filas."],
    [/^(\d+) rows\.$/, (m) => m[1] + " filas."],
    [/^Import up to (.+) rows at a time\.$/, (m) => "Importa hasta " + m[1] + " filas a la vez."],
    [/^imported (\d+) jobs$/, (m) => "importó " + m[1] + " trabajos"],
    [/^imported the job (.+)$/, (m) => "importó el trabajo " + m[1]],
    [/^imported 1 client$/, () => "importó 1 cliente"],
    [/^imported (\d+) clients$/, (m) => "importó " + m[1] + " clientes"],
    // Job files (files.js)
    [/^(\d+) files? ready$/, (m) => plural(m[1], "archivo listo", "archivos listos")],
    [/^“(.+)” is larger than 25 MB\.$/, (m) => "“" + m[1] + "” pesa más de 25 MB."],
    [/^"(.+)" is larger than 25 MB\.$/, (m) => "\"" + m[1] + "\" pesa más de 25 MB."],
    [/^"(.+)" isn't a file type BuildFree keeps\. .+$/, (m) => "\"" + m[1] + "\" no es un tipo de archivo que BuildFree guarde. Usa PDF, fotos, Word, Excel, PowerPoint, CSV, texto, dibujos DWG/DXF o ZIP."],
    [/^A job can have up to (.+) files\.$/, (m) => "Un trabajo puede tener hasta " + m[1] + " archivos."],
    [/^Delete “(.+)”\? This can’t be undone\.$/, (m) => "¿Borrar “" + m[1] + "”? No se puede deshacer."],
    [/^added (.+) to (Plans|Permits|Contracts|Other)$/, (m) => "agregó " + m[1].replace(/^(\d+) files$/, "$1 archivos") + " a " + translate(m[2])],
    [/^deleted (.+) from (Plans|Permits|Contracts|Other)$/, (m) => "eliminó " + m[1] + " de " + translate(m[2])],
    [/^moved (.+) to (Plans|Permits|Contracts|Other)$/, (m) => "movió " + m[1] + " a " + translate(m[2])],
    [/^shared (.+) with the field crew$/, (m) => "compartió " + m[1] + " con el personal de campo"],
    [/^made (.+) office only$/, (m) => "dejó " + m[1] + " solo para la oficina"],
    [/^Folder names can be up to (\d+) characters\.$/, (m) => "Los nombres de carpeta pueden tener hasta " + m[1] + " caracteres."],
    [/^added (\d+) photos? to the (.+) folder$/, (m) => "agregó " + plural(m[1], "foto", "fotos") + " a la carpeta " + m[2]],
    [/^added (\d+) photos?$/, (m) => "agregó " + plural(m[1], "foto", "fotos")],
    [/^moved (\d+) photos? to the (.+) folder$/, (m) => "movió " + plural(m[1], "foto", "fotos") + " a la carpeta " + m[2]],
    [/^moved (\d+) photos? out of their folder$/, (m) => "sacó " + plural(m[1], "foto", "fotos") + " de su carpeta"],
    [/^renamed the (.+) photo folder to (.+)$/, (m) => "cambió el nombre de la carpeta de fotos " + m[1] + " a " + m[2]],
    [/^The log was saved, but some photos didn’t upload: (.+)$/, (m) => "El reporte se guardó, pero algunas fotos no se subieron: " + translate(m[1])],
    [/^Start (.+) · End (.+)$/, (m) => "Inicio " + m[1] + " · Fin " + m[2]],
    [/^Start (.+)$/, (m) => "Inicio " + m[1]], [/^End (.+)$/, (m) => "Fin " + m[1]],
    [/^Job #(\d+)$/, (m) => "Trabajo #" + m[1]],
    [/^Delete “(.+)”\? Its daily logs, photos, files and to-dos are deleted too; time worked on it is kept\. This can’t be undone\.$/, (m) => "¿Borrar “" + m[1] + "”? También se borran sus reportes diarios, fotos, archivos y pendientes; las horas trabajadas se conservan. No se puede deshacer."],
    [/^Delete this daily log and its (\d+) photo\(s\)\?$/, (m) => "¿Borrar este reporte diario y sus " + m[1] + " foto(s)?"],
    [/^Photos \((\d+)\)$/, (m) => "Fotos (" + m[1] + ")"],
    [/^Delete client “(.+)”\? Their jobs are kept\.$/, (m) => "¿Borrar el cliente “" + m[1] + "”? Sus trabajos se conservan."],

    // Estimates and change orders
    [/^Original \(estimate #(\d+)\)$/, (m) => "Original (estimado #" + m[1] + ")"],
    [/^Approved changes \((\d+)\)$/, (m) => "Cambios aprobados (" + m[1] + ")"],
    [/^Waiting on approval \((\d+)\)$/, (m) => "Esperando aprobación (" + m[1] + ")"],
    [/^([+-]?\d+) days?$/, (m) => m[1] + (Math.abs(+m[1]) === 1 ? " día" : " días")],
    [/^CO #(\d+)$/, (m) => "OC #" + m[1]], [/^CO #(\d+) (.+)$/, (m) => "OC #" + m[1] + " " + m[2]],
    [/^(Estimate|Change order|Invoice) #(\d+) · (.+)$/, (m) => ({ Estimate: "Estimado #", "Change order": "Orden de cambio #", Invoice: "Factura #" })[m[1]] + m[2] + " · " + m[3]],
    [/^Tax on materials \((.+)\)$/, (m) => "Impuesto sobre materiales (" + m[1] + ")"],
    [/^(Description|Category|Quantity|Unit|Unit cost|Amount), line (\d+)$/, (m) => ({ Description: "Descripción", Category: "Categoría", Quantity: "Cantidad", Unit: "Unidad", "Unit cost": "Costo unitario", Amount: "Importe" })[m[1]] + ", línea " + m[2]],
    [/^Remove line (\d+)$/, (m) => "Quitar línea " + m[1]],
    [/^← Back to (.+)$/, (m) => "← Volver a " + m[1]],
    [/^New (estimate|change order)$/, (m) => m[1] === "estimate" ? "Nuevo estimado" : "Nueva orden de cambio"],
    [/^(Estimate|Change order) #(\d+)$/, (m) => (m[1] === "Estimate" ? "Estimado #" : "Orden de cambio #") + m[2]],
    [/^Change Order #(\d+)$/, (m) => "Orden de cambio #" + m[1]],
    [/^Delete (estimate|change order) #(\d+)\? This can’t be undone\.$/, (m) => "¿Borrar " + kind(m[1]) + " #" + m[2] + "? No se puede deshacer."],
    [/^(Approved|Declined) by (.+) in the customer portal on (.+?)\.?$/, (m) => (m[1] === "Approved" ? "Aprobado" : "Rechazado") + " por " + m[2] + " en el portal del cliente el " + m[3] + (m[3].endsWith(".") ? "" : ".")],
    [/^(Approved|Declined) by (.+?) on (.+?)(?:: “(.*)”|\.)$/, (m) => (m[1] === "Approved" ? "Aprobado" : "Rechazado") + " por " + m[2] + " el " + m[3] + (m[4] !== undefined ? ": “" + m[4] + "”" : m[3].endsWith(".") ? "" : ".")],
    [/^This (estimate|change order) is approved, so it’s locked\. Make a copy to change it\.$/, (m) => (m[1] === "estimate" ? "Este estimado está aprobado" : "Esta orden de cambio está aprobada") + ", así que está bloqueado. Haz una copia para cambiarlo."],
    [/^Create (estimate|change order)$/, (m) => m[1] === "estimate" ? "Crear estimado" : "Crear orden de cambio"],
    [/^Original contract \(estimate #(\d+)\)$/, (m) => "Contrato original (estimado #" + m[1] + ")"],
    [/^Sales tax on materials \((.+)\)$/, (m) => "Impuesto sobre materiales (" + m[1] + ")"],
    [/^Schedule: this change (adds|removes) (\d+) days?\.?$/, (m) => "Calendario: este cambio " + (m[1] === "adds" ? "agrega " : "quita ") + plural(m[2], "día", "días") + "."],

    // Invoices
    [/^(\d+) overdue invoices?$/, (m) => plural(m[1], "factura vencida", "facturas vencidas")],
    [/^(\$[\d,]+\.\d\d) due$/, (m) => m[1] + " pendiente"],
    [/^Progress payment (\d+)$/, (m) => "Pago parcial " + m[1]],
    [/^Amount, line (\d+)$/, (m) => "Importe, línea " + m[1]],
    [/^(.+)% of contract \((.+)\)$/, (m) => m[1] + "% del contrato (" + m[2] + ")"],
    [/^Remaining balance \((.+)\)$/, (m) => "Saldo restante (" + m[1] + ")"],
    [/^Delete payment of (.+)$/, (m) => "Borrar pago de " + m[1]],
    [/^Delete this (.+) payment\? Only do this if it was entered by mistake\.$/, (m) => "¿Borrar este pago de " + m[1] + "? Hazlo solo si se registró por error."],
    [/^Invoice #(\d+)$/, (m) => "Factura #" + m[1]],
    [/^Delete invoice #(\d+)\? This can’t be undone\.$/, (m) => "¿Borrar la factura #" + m[1] + "? No se puede deshacer."],
    [/^Date: (.+)$/, (m) => "Fecha: " + m[1]], [/^Due: (.+)$/, (m) => "Vence: " + m[1]],
    [/^Payment received (.+)$/, (m) => "Pago recibido " + m[1]],

    // Time clock
    [/^(.+) · since (.+?)( · (.+))?$/, (m) => m[1] + " · desde " + m[2] + (m[4] ? " · " + m[4] : "")],
    [/^(.+) – now$/, (m) => m[1] + " – ahora"],
    [/^· (\d+) min break$/, (m) => "· " + m[1] + " min de descanso"],
    [/^since (.+)$/, (m) => "desde " + m[1]], [/^· since (.+)$/, (m) => "· desde " + m[1]],
    [/^Clocks you out of (.+) and into the job you pick, starting now\.$/, (m) => "Te saca de " + m[1] + " y te mete al trabajo que elijas, a partir de ahora."],
    [/^Unpaid break on (.+) \(minutes\)$/, (m) => "Descanso sin pago en " + m[1] + " (minutos)"],
    [/^This week · (.+)$/, (m) => "Esta semana · " + m[1]],
    [/^The download didn’t work \((\d+)\)\.?$/, (m) => "La descarga no funcionó (" + m[1] + ")."],
    [/^On the clock now \((\d+)\)$/, (m) => "Trabajando ahora (" + m[1] + ")"],
    [/^(Totals|Your totals) \(hours\)$/, (m) => word(m[1]) + " (horas)"],
    [/^(\d+) min break$/, (m) => m[1] + " min de descanso"],
    [/^Approved by (.+)$/, (m) => "Aprobado por " + m[1]],
    [/^· Over 12 h, check it$/, () => "· Más de 12 h, revísalo"],
    [/^That's (\d+) invoices\. QuickBooks takes up to 100 at a time, so pick fewer days\.$/, (m) => "Son " + m[1] + " facturas. QuickBooks acepta hasta 100 a la vez, así que elige menos días."],
    [/^That's (\d+) invoice lines\. QuickBooks takes up to 1000 at a time, so pick fewer days\.$/, (m) => "Son " + m[1] + " líneas de factura. QuickBooks acepta hasta 1000 a la vez, así que elige menos días."],
    [/^· Still on the clock after 12 h\. Did they forget to clock out\?$/, () => "· Sigue trabajando después de 12 h. ¿Se le olvidó marcar salida?"],
    [/^Added or changed by (.+)$/, (m) => "Agregado o cambiado por " + m[1]],
    [/^· edited$/, () => "· editado"],
    [/^Delete (.+)’s time on (.+)\?.*$/, (m) => "¿Borrar las horas de " + m[1] + " del " + m[2] + "?"],
    [/^(.+) \(no longer on the team\)$/, (m) => m[1] + " (ya no está en el equipo)"],
    [/^(.+) \(deleted job\)$/, (m) => m[1] + " (trabajo borrado)"],

    // Customer portal, office side
    [/^Link made by (.+?) on (.+?)\. (?:Customer last opened it (.+)\.|(Your customer hasn’t opened it yet\.))$/, (m) => "Enlace creado por " + m[1] + " el " + m[2] + ". " + (m[3] ? "El cliente lo abrió por última vez el " + m[3] + "." : ES[m[4]])],
    [/^Link made by (.+) on (.+)$/, (m) => "Enlace creado por " + m[1] + " el " + m[2]],
    [/^Customer last opened it (.+)$/, (m) => "El cliente lo abrió por última vez el " + m[1]],

    // Customer portal, customer side
    [/^Starts (.+) · Finishes (.+)$/, (m) => "Empieza el " + m[1] + " · Termina el " + m[2]],
    [/^Starts (.+)$/, (m) => "Empieza el " + m[1]], [/^Finishes (.+)$/, (m) => "Termina el " + m[1]],
    [/^Prepared for (.+)$/, (m) => "Preparado para " + m[1]],
    [/^(\d+) items need your answer$/, (m) => m[1] + " documentos esperan tu respuesta"],
    [/^Due (.+) · (.+) left$/, (m) => "Vence " + m[1] + " · faltan " + m[2]],
    [/^Due (.+)$/, (m) => "Vence " + m[1]],
    [/^Questions about your project\? Contact (.+)\.?$/, (m) => "¿Preguntas sobre tu proyecto? Comunícate con " + m[1] + "."],
    [/^Approve this (estimate|change order)$/, (m) => m[1] === "estimate" ? "Aprobar este estimado" : "Aprobar esta orden de cambio"],
    [/^Decline this (estimate|change order)$/, (m) => m[1] === "estimate" ? "Rechazar este estimado" : "Rechazar esta orden de cambio"],
    [/^I approve (.+?) for (.+?) and authorize (.+) to do this work as described\.$/, (m) => "Apruebo " + m[1].replace(/^(estimate|change order)/, (k) => kind(k)) + " por " + m[2] + " y autorizo a " + m[3] + " a hacer este trabajo como se describe."],
    [/^(.+) is waiting for your answer on this (estimate|change order)\.?$/, (m) => m[1] + " espera tu respuesta sobre " + (m[2] === "estimate" ? "este estimado." : "esta orden de cambio.")],
    [/^Issued (.+) · Due (.+)$/, (m) => "Emitida el " + m[1] + " · Vence el " + m[2]],
    [/^Issued (.+)$/, (m) => "Emitida el " + m[1]],
    [/^To pay, contact (.+)\.$/, (m) => "Para pagar, comunícate con " + m[1] + "."],
    [/^Paid (.+) · (Check|Card|Cash|Zelle|Bank transfer|Other|Payment)$/, (m) => "Pagado el " + m[1] + " · " + word(m[2])],
    [/^Paid (.+)$/, (m) => "Pagado el " + m[1]],

    // Messages from the API with names or numbers in them
    [/^This (estimate|change order) is approved, so it can't be changed\. Make a copy to start a new version\.$/, (m) => (m[1] === "estimate" ? "Este estimado está aprobado" : "Esta orden de cambio está aprobada") + ", así que no se puede cambiar. Haz una copia para empezar otra versión."],
    [/^This (estimate|change order) is approved, so it can't be deleted\. If it was approved by mistake, change its status first\.$/, (m) => (m[1] === "estimate" ? "Este estimado está aprobado" : "Esta orden de cambio está aprobada") + ", así que no se puede borrar. Si se aprobó por error, cambia primero su estado."],
    [/^Give the (estimate|change order) a title\.$/, (m) => "Ponle un título a " + kind(m[1]) + "."],
    [/^Up to (\d+) line items are allowed\.$/, (m) => "Se permiten hasta " + m[1] + " líneas."],
    [/^That's more than the (.+) still owed on this invoice\.$/, (m) => "Es más de los " + m[1] + " que se deben en esta factura."],
    [/^An invoice can have up to (\d+) lines\.$/, (m) => "Una factura puede tener hasta " + m[1] + " líneas."],
    [/^Line (\d+): add a description\.$/, (m) => "Línea " + m[1] + ": agrega una descripción."],
    [/^Line (\d+): description is too long\.$/, (m) => "Línea " + m[1] + ": la descripción es demasiado larga."],
    [/^Line (\d+): amount is too large\.$/, (m) => "Línea " + m[1] + ": el importe es demasiado grande."],
    [/^Check the box to approve this (estimate|change order)\.$/, (m) => "Marca la casilla para aprobar " + (m[1] === "estimate" ? "este estimado." : "esta orden de cambio.")],
    [/^This (estimate|change order) was already (approved|declined|sent|draft)\. Reload the page to see the latest\.$/, (m) => (m[1] === "estimate" ? "Este estimado ya estaba " : "Esta orden de cambio ya estaba ") + status(m[2]) + ". Vuelve a cargar la página para ver lo más reciente."],
    [/^This (estimate|change order) was changed since you opened it\. Reload the page to see the latest version\.$/, (m) => (m[1] === "estimate" ? "Este estimado cambió" : "Esta orden de cambio cambió") + " desde que la abriste. Vuelve a cargar la página para ver la versión más reciente."],
    [/^Job number (\d+) is already used by “(.+)”\.$/, (m) => "El número de trabajo " + m[1] + " ya lo usa “" + m[2] + "”."],
    [/^Too many wrong passwords for this email\. Try again in (\d+) minutes?\.$/, (m) => "Demasiadas contraseñas equivocadas para este correo. Inténtalo otra vez en " + plural(m[1], "minuto", "minutos") + "."],
    [/^Upload up to (\d+) photos at a time\.$/, (m) => "Sube hasta " + m[1] + " fotos a la vez."],
    [/^A daily log can hold up to (\d+) photos\.$/, (m) => "Un reporte diario puede tener hasta " + m[1] + " fotos."],
    [/^"(.+)" is empty\.$/, (m) => "“" + m[1] + "” está vacío."],
    [/^"(.+)" is larger than 10 MB\.$/, (m) => "“" + m[1] + "” pesa más de 10 MB."],
    [/^"(.+)" isn't a JPEG, PNG, GIF or WebP photo\.$/, (m) => "“" + m[1] + "” no es una foto JPEG, PNG, GIF ni WebP."],
    [/^Ask for up to (\d+) days at a time\.$/, (m) => "Pide hasta " + m[1] + " días a la vez."],
    [/^Up to (\d+) days off are allowed\.$/, (m) => "Se permiten hasta " + m[1] + " días libres."],
    [/^Assign up to (\d+) people\.$/, (m) => "Asigna hasta " + m[1] + " personas."],
    [/^You're already clocked in to (.+)\. Clock out or switch jobs first\.$/, (m) => "Ya marcaste entrada en " + m[1] + ". Marca salida o cambia de trabajo primero."],
    [/^Approve up to (\d+) entries at a time\.$/, (m) => "Aprueba hasta " + m[1] + " registros a la vez."],
    [/^A shift can be up to (\d+) hours\. Enter longer time as separate shifts\.$/, (m) => "Un turno puede durar hasta " + m[1] + " horas. Registra el tiempo más largo en turnos separados."],
    [/^This overlaps (.+)'s time on (.+) \((.+), (.+)\)\.$/, (m) => "Se cruza con las horas de " + m[1] + " del " + day(m[2]) + " (" + m[3] + ", " + m[4] + ")."],

    // Activity feed lines with names, numbers or dates
    [/^(added|updated|deleted) client (.+)$/, (m) => ({ added: "agregó al cliente ", updated: "actualizó al cliente ", deleted: "borró al cliente " })[m[1]] + m[2]],
    [/^changed the job number from (\d+) to (\d+)$/, (m) => "cambió el número de trabajo de " + m[1] + " a " + m[2]],
    [/^changed the status to (.+)$/, (m) => "cambió el estado a " + word(m[1])],
    [/^(added|edited|deleted) (?:a|the) daily log for (.+)$/, (m) => ({ added: "agregó un reporte diario del ", edited: "editó el reporte diario del ", deleted: "borró el reporte diario del " })[m[1]] + day(m[2])],
    [/^added (\d+) photos? to the daily log for (.+)$/, (m) => "agregó " + plural(m[1], "foto", "fotos") + " al reporte diario del " + day(m[2])],
    [/^captioned a photo · (.+)$/, (m) => "describió una foto · " + m[1]],
    [/^(added|edited|checked off|reopened|deleted) a to-do · (.+)$/, (m) => ({ added: "agregó un pendiente · ", edited: "editó un pendiente · ", "checked off": "terminó un pendiente · ", reopened: "reabrió un pendiente · ", deleted: "borró un pendiente · " })[m[1]] + m[2]],
    [/^invited (.+) to join as (Owner|Office|Field)$/, (m) => "invitó a " + m[1] + " a unirse como " + word(m[2])],
    [/^canceled the invite for (.+)$/, (m) => "canceló la invitación de " + m[1]],
    [/^changed (.+)'s role to (Owner|Office|Field)$/, (m) => "cambió el rol de " + m[1] + " a " + word(m[2])],
    [/^removed (.+) from the team$/, (m) => "quitó a " + m[1] + " del equipo"],
    [/^(created|updated|deleted) (estimate|change order|invoice) #(\d+) · (.+)$/, (m) => ({ created: "creó ", updated: "actualizó ", deleted: "borró " })[m[1]] + doc(m[2], m[3], m[4])],
    [/^marked (estimate|change order|invoice) #(\d+) (draft|sent|approved|declined|void)$/, (m) => "marcó " + doc(m[1], m[2]) + " como " + status(m[3])],
    [/^copied (estimate|change order) #(\d+) to #(\d+)$/, (m) => "copió " + doc(m[1], m[2]) + " como #" + m[3]],
    [/^(recorded|deleted) a (.+) payment on invoice #(\d+)$/, (m) => (m[1] === "recorded" ? "registró un pago de " : "borró un pago de ") + m[2] + " en la factura #" + m[3]],
    [/^(approved|declined) (estimate|change order) #(\d+) · (.+) \((.+)\) in the customer portal(: "(.*)")?$/, (m) => (m[1] === "approved" ? "aprobó " : "rechazó ") + doc(m[2], m[3], m[4]) + " (" + m[5] + ") en el portal del cliente" + (m[7] !== undefined ? ": \"" + m[7] + "\"" : "")],
    [/^scheduled (.+) for (.+)$/, (m) => "programó " + m[1] + " para el " + day(m[2]).replace(/ to /, " al ")],
    [/^moved (.+?) to ((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat), .+)$/, (m) => "movió " + m[1] + " al " + day(m[2]).replace(/ to /, " al ")],
    [/^updated the schedule item (.+)$/, (m) => "actualizó la actividad " + m[1]],
    [/^(finished|reopened) (.+)$/, (m) => (m[1] === "finished" ? "terminó " : "reabrió ") + m[2]],
    [/^clocked out \((.+)\)$/, (m) => "marcó salida (" + m[1] + ")"],
    [/^switched to this job from (.+)$/, (m) => "se cambió a este trabajo desde " + m[1]],
    [/^added (.+) for (.+) on ((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat), .+)$/, (m) => "agregó " + m[1] + " para " + m[2] + " el " + day(m[3])],
    [/^(changed|deleted) (.+)'s time on (.+)$/, (m) => (m[1] === "changed" ? "cambió las horas de " : "borró las horas de ") + m[2] + " del " + day(m[3])],
    [/^(approved|unapproved) (.+) of (.+)'s time$/, (m) => (m[1] === "approved" ? "aprobó " : "quitó la aprobación de ") + m[2] + " de " + m[3]],
    [/^(.+) \(customer\)$/, (m) => m[1] + " (cliente)"],

    [/^(Owner|Office|Field):$/, (m) => word(m[1]) + ":"],
    [/^(\$[\d,]+\.\d\d) left$/, (m) => "faltan " + m[1]],

    // Last, so the fuller "Delete …?" and "Remove …?" questions above are matched first.
    [/^Delete (.+)$/, (m) => "Borrar " + m[1]],
    [/^Remove (.+)$/, (m) => "Quitar " + m[1]]
  ];

  function translate(text) {
    if (lang !== "es" || !text) return null;
    const core = text.trim();
    if (!core) return null;
    const lead = text.slice(0, text.indexOf(core)), trail = text.slice(text.indexOf(core) + core.length);
    let out = ES[core];
    if (out === undefined) {
      for (const [re, fn] of PATTERNS) {
        const m = core.match(re);
        if (m) { out = fn(m); break; }
      }
    }
    return out === undefined || out === null ? null : lead + out + trail;
  }
  window.bfT = (text) => translate(text) ?? text;

  /* ---------- Translating the page as it's drawn ---------- */
  // Each text and attribute remembers its English, so switching back works
  // without reloading. Text inside inputs, text areas and scripts is left alone.
  const english = new WeakMap(); // text node -> { en, shown }
  const ATTRS = ["placeholder", "title", "aria-label"];
  const attrEnglish = new WeakMap(); // element -> { attr: { en, shown } }
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA"]);

  function doText(node) {
    const p = node.parentNode;
    if (!p || SKIP.has(p.nodeName)) return;
    if (p.closest && p.closest('[translate="no"]')) return;   // people's own words, like column names from their file
    let rec = english.get(node);
    if (!rec || node.data !== rec.shown) rec = { en: node.data };
    const out = translate(rec.en);
    rec.shown = out ?? rec.en;
    english.set(node, rec);
    if (node.data !== rec.shown) node.data = rec.shown;
  }
  function doAttrs(el) {
    let recs = attrEnglish.get(el);
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a);
      recs = recs || {};
      let rec = recs[a];
      if (!rec || v !== rec.shown) rec = { en: v };
      rec.shown = translate(rec.en) ?? rec.en;
      recs[a] = rec;
      if (v !== rec.shown) el.setAttribute(a, rec.shown);
    }
    if (recs) attrEnglish.set(el, recs);
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
    doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n = tw.nextNode();
    while (n) {
      if (n.nodeType === 3) doText(n);
      else doAttrs(n);
      n = tw.nextNode();
    }
    addSwitch(root);
  }
  const observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "childList") m.addedNodes.forEach(walk);
      else if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") doAttrs(m.target);
    }
  });

  /* ---------- Pop-up messages ---------- */
  const alert0 = window.alert.bind(window), confirm0 = window.confirm.bind(window);
  window.alert = (msg) => alert0(window.bfT(String(msg)));
  window.confirm = (msg) => confirm0(window.bfT(String(msg)));

  /* ---------- The EN / ES switch ---------- */
  // In the top bar of the app and the customer portal, and under the sign-in
  // and join forms.
  function switchButton(cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.setAttribute("data-lang-switch", "");
    b.lang = lang === "es" ? "en" : "es";
    b.textContent = lang === "es" ? "English" : "Español";
    b.title = lang === "es" ? "Switch to English" : "Cambiar a español";
    b.addEventListener("click", () => setLang(lang === "es" ? "en" : "es"));
    return b;
  }
  function addSwitch(root) {
    const scope = root.querySelector ? root : document;
    const bar = (root.matches && root.matches(".top .bar") ? root : scope.querySelector(".top .bar"));
    if (bar && !bar.querySelector("[data-lang-switch]")) {
      const logout = [...bar.children].find((c) => c.tagName === "BUTTON" && c.classList.contains("tab") && !c.closest(".tabs"));
      const b = switchButton("tab");
      if (!bar.querySelector(".tabs")) b.style.cssText = "margin-left:auto;background:none;border:1px solid currentColor;border-radius:999px;padding:2px 10px;font:inherit;font-size:13px;color:inherit;opacity:.8;cursor:pointer";
      logout ? bar.insertBefore(b, logout) : bar.append(b);
    }
    const card = (root.matches && root.matches("form.card, .auth .card") ? root : scope.querySelector && scope.querySelector(".auth .card"));
    if (card && !card.querySelector("[data-lang-switch]")) {
      const b = switchButton("link");
      b.style.justifySelf = "center";
      card.append(b);
    }
  }

  function retranslateAll() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-lang-switch]").forEach((b) => b.remove());
    walk(document.body);
  }
  function setLang(next) {
    lang = next;
    try { localStorage.setItem(KEY, next); } catch {}
    retranslateAll();
    // Dates were drawn in the old language, so draw the page again when it can
    // be done without losing anything; otherwise reload it.
    const app = document.querySelector(".top .tabs") && typeof window.render === "function";
    if (app) window.render(); else location.reload();
  }
  window.bfLang = () => lang;

  function start() {
    document.documentElement.lang = lang;
    walk(document.body);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
