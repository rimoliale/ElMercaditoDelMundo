const SUPABASE_URL = 'https://sacyevqpfqobpennpwzo.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_iIFuOmdVET7Xj8NDQeoJ8Q_A8kTVsnq';
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Función para limpiar #access_token=... o ?code=... de la barra de direcciones
function limpiarUrlAuth() {
  if (window.location.hash.includes('access_token') || window.location.search.includes('code=')) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

$(document).ready(function () {
  let modoRegistro = false;

  // =========================================================
  // 1. ABRIR Y CERRAR MODAL
  // =========================================================
  $(document).on('click', '#btnAbrirLoginModal', function (e) {
    e.preventDefault();
    resetearAModoLogin();
    $('#loginModalOverlay').css('display', 'flex');
  });

  function cerrarModal() {
    $('#loginModalOverlay').hide();
  }

  $(document).on('click', '#cboxClose', function (e) {
    e.preventDefault();
    cerrarModal();
  });

  $(document).on('click', '#loginModalOverlay', function (e) {
    if (e.target.id === 'loginModalOverlay') cerrarModal();
  });

  // =========================================================
  // 2. PARTE A: INGRESAR CON GMAIL (BOTÓN GOOGLE OAUTH)
  // =========================================================
  $(document).on('click', '#btnLoginGoogleModal, a[data-provider="google"]', async function (e) {
    e.preventDefault();
    $('#loginModalMensaje').text('');

    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });

    if (error) {
      $('#loginModalMensaje').text('Error al conectar con Google: ' + error.message);
    }
  });

  // Cuando vuelve de Google, busca o registra al cliente en la tabla "clientes"
  supabaseClient.auth.onAuthStateChange(async (event, session) => {

    if (event === 'SIGNED_OUT') 
    {
      limpiarUrlAuth();
      return;
    }

    if (!session || !session.user) return;

    $('#btnAbrirLoginModal').text(session.user.name + " " + session.user.apellido);

    const email = session.user.email;
    const meta = session.user.user_metadata || {};
    const partes = (meta.full_name || meta.name || '').trim().split(' ');
    const nombreGoogle = partes[0] || '';
    const apellidoGoogle = partes.slice(1).join(' ') || '';

    let { data: cliente } = await supabaseClient
      .from('clientes')
      .select('*')
      .eq('email', email)
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!cliente) {
      const { data: nuevo } = await supabaseClient
        .from('clientes')
        .insert([{
          email: email,
          nombre: nombreGoogle,
          apellido: apellidoGoogle
        }])
        .select()
        .single();

      cliente = nuevo || { email, nombre: nombreGoogle, apellido: apellidoGoogle };
    }

    guardarSesionYActualizarHeader(cliente);
    cerrarModal();
  });

  // =========================================================
  // 3. PARTE B: ALTERNAR A "REGISTRARSE" (PIDE USUARIO GMAIL)
  // =========================================================
  function resetearAModoLogin() {
    modoRegistro = false;
    $('#loginModalMensaje').text('');
    $('#filaNombreRegistro').hide();
    $('#username').attr('placeholder', 'Nombre de usuario o Email*').attr('type', 'text').val('');
    $('#password').val('');
    $('#login1').val('Ingresar');
    $('#filaRememberMe, #filaLostPassword').show();
    $('#textoCambioModo').html(
      '¿Es nuevo en Pop? <a href="#" class="phoen_signup cboxElement" id="btnAlternarRegistro">Registrarse</a>'
    );
  }

  $(document).on('click', '#btnAlternarRegistro', function (e) {
    e.preventDefault();
    modoRegistro = !modoRegistro;
    $('#loginModalMensaje').text('');

    if (modoRegistro) {
      // MODO REGISTRO: pide Nombre + Correo Gmail + Contraseña
      $('#filaNombreRegistro').show();
      $('#reg_nombre_modal').val('').focus();
      $('#username')
        .attr('placeholder', 'Tu correo Gmail* (ej: usuario@gmail.com)')
        .attr('type', 'email')
        .val('');
      $('#password').val('');
      $('#login1').val('Registrarme');
      $('#filaRememberMe, #filaLostPassword').hide();
      $('#textoCambioModo').html(
        '¿Ya tienes cuenta? <a href="#" class="phoen_signup cboxElement" id="btnAlternarRegistro">Ingresar</a>'
      );
    } else {
      resetearAModoLogin();
    }
  });

  // =========================================================
  // 4. ENVÍO DEL FORMULARIO (REGISTRO CON GMAIL O LOGIN MANUAL)
  // =========================================================
  $(document).on('submit', '#js_login', async function (e) {
    e.preventDefault();
    const identificador = $.trim($('#username').val() || '');
    const password = $('#password').val() || '';
    const nombreCompleto = $.trim($('#reg_nombre_modal').val() || '');

    $('#loginModalMensaje').text('');

    if (!identificador || !password) {
      $('#loginModalMensaje').text('Complete todos los campos obligatorios.');
      return;
    }

    $('.loader1').show();

    try {
      if (modoRegistro) {
        // --- FLUJO DE REGISTRO ---
        if (!nombreCompleto) {
          throw new Error('Ingresa tu nombre y apellido.');
        }
        if (!identificador.toLowerCase().endsWith('@gmail.com')) {
          throw new Error('Por favor ingresa una dirección de Gmail válida (@gmail.com).');
        }

        // Verificar si ese Gmail ya existe
        const { data: yaExiste } = await supabaseClient
          .from('clientes')
          .select('id')
          .eq('email', identificador.toLowerCase())
          .maybeSingle();

        if (yaExiste) {
          throw new Error('Ese Gmail ya está registrado. Toca "Ingresar" para acceder.');
        }

        const partes = nombreCompleto.split(' ');
        const nombre = partes[0] || '';
        const apellido = partes.slice(1).join(' ') || '';

        const { data: nuevoCliente, error: errInsert } = await supabaseClient
          .from('clientes')
          .insert([{
            email: identificador.toLowerCase(),
            nombre: nombre,
            apellido: apellido,
            password: password
          }])
          .select()
          .single();

        if (errInsert) throw errInsert;

        guardarSesionYActualizarHeader(nuevoCliente);
        cerrarModal();

      } else {
        // --- FLUJO DE INGRESO MANUAL ---
        let query = supabaseClient
          .from('clientes')
          .select('*')
          .eq('password', password)
          .limit(1);

        query = identificador.includes('@')
          ? query.eq('email', identificador.toLowerCase())
          : query.or(`nombre_usuario.ilike.${identificador},nombre.ilike.${identificador}`);

        const { data: encontrados, error: errSelect } = await query;
        if (errSelect) throw errSelect;

        if (!encontrados || encontrados.length === 0) {
          throw new Error('Usuario/Gmail o contraseña incorrectos.');
        }

        guardarSesionYActualizarHeader(encontrados[0]);
        cerrarModal();
      }
    } catch (err) {
      $('#loginModalMensaje').text(err.message || 'Ocurrió un error.');
    } finally {
      $('.loader1').hide();
    }
  });

  // =========================================================
  // 5. GUARDAR SESIÓN Y MOSTRAR USUARIO EN BARRA SUPERIOR
  // =========================================================
  function guardarSesionYActualizarHeader(cliente) {
    if (!cliente) return;
    sessionStorage.setItem('usuario_sesion', JSON.stringify(cliente));
    $('#btnAbrirLoginModal').hide();
    $('#usuarioLogueadoHeader')
      .html(`${cliente.nombre}` + ' ' + `${cliente.apellido}`)
     //   </strong> (<a href="#" id="btnCerrarSesionHeader">Salir</a>)`)//SALIR LOGIN OUT
      .show();
  }

  // Mantener sesión al navegar entre páginas
  const sesionActiva = sessionStorage.getItem('usuario_sesion');
  if (sesionActiva) {
    try {
      guardarSesionYActualizarHeader(JSON.parse(sesionActiva));
    } catch (e) {}
  }

  $(document).on('click', '#btnCerrarSesionHeader', async function (e) {
    e.preventDefault();
    sessionStorage.removeItem('usuario_sesion');
    await supabaseClient.auth.signOut();
    $('#usuarioLogueadoHeader').hide().empty();
    $('#btnAbrirLoginModal').show();
  });
});