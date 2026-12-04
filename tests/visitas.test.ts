import { beforeEach, describe, expect, it } from 'vitest';
import {
  PATRON_FOLIO,
  folioNuevo,
  requisitosVisita,
  visitaEsquema,
} from '../shared/visitas';
import { JPEG, PDF, visitaCompleta } from './datos';
import { crearEntorno } from './entorno';

type E = Awaited<ReturnType<typeof crearEntorno>>;
let t: E;

beforeEach(async () => {
  t = await crearEntorno();
});

const registrar = (cookie: string, extra = {}) =>
  t.pedir('POST', '/api/v1/visitas', { cookie, cuerpo: visitaCompleta(extra) });

describe('registrar una visita', () => {
  it('guarda la visita como «registrada», con quién y cuándo, y su auditoría en el mismo batch', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    const r = await registrar(tec.cookie);
    expect(r.status).toBe(201);
    expect(r.datos.creada).toBe(true);
    expect(r.datos.visita).toMatchObject({
      visita_num: 'HV-20261101-080000',
      estado: 'registrada',
      registrado_por: 'Nombre beto',
    });
    const fila = await t.DB.prepare(
      'SELECT v.estado, v.registrado_por, v.registrado_en, v.capturado_en, r.has_modem1, r.materiales_json FROM registros r JOIN visitas_registro v ON v.registro_id = r.id',
    ).first<any>();
    expect(fila).toMatchObject({
      estado: 'registrada',
      registrado_por: tec.id,
      registrado_en: t.reloj.ahora,
      capturado_en: '2026-11-01T16:30:00.000Z',
      has_modem1: 0,
    });
    const aud = await t.DB.prepare(
      "SELECT accion, entidad_id, despues FROM auditoria WHERE entidad = 'visita'",
    ).first<any>();
    expect(aud.accion).toBe('registrar');
    expect(JSON.parse(aud.despues).firma_img).toBeUndefined();
  });

  it('reenviar la misma visita no la duplica (sincronización sin conexión, E1)', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    expect((await registrar(tec.cookie)).status).toBe(201);
    const otra = await registrar(tec.cookie);
    expect(otra.status).toBe(200);
    expect(otra.datos.creada).toBe(false);
    expect(
      (await t.DB.prepare('SELECT COUNT(*) AS n FROM registros').first<{
        n: number;
      }>())!.n,
    ).toBe(1);
    // El mismo número usado por otra persona es un conflicto.
    const ana = await t.crearUsuario('ana', 'tecnico');
    expect((await registrar(ana.cookie)).status).toBe(409);
  });

  it('el folio es legible y único aunque se generen muchos en el mismo segundo', () => {
    const ahora = new Date(2026, 10, 12, 9, 5, 7);
    const folios = Array.from({ length: 500 }, () => folioNuevo(ahora));
    expect(folios[0]).toMatch(/^IR-20261112-090507-[A-Z2-9]{4}$/);
    expect(folios.every(f => PATRON_FOLIO.test(f))).toBe(true);
    expect(new Set(folios).size).toBeGreaterThan(495);
  });

  it('rechaza una visita incompleta con los campos que faltan', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    const r = await registrar(tec.cookie, {
      hora_salida: '',
      num_fotos: 0,
      firma_img: null,
    });
    expect(r.status).toBe(400);
    expect(r.datos[0].faltantes).toEqual(
      expect.arrayContaining(['hora_salida', 'fotos', 'firma_img']),
    );
  });

  it('exige lo que aplica según las respuestas (potencial, batería, módem, COOPER)', () => {
    const ctx = { camposTablero: [], hayOpciones: () => false, fotos: 1 };
    const falta = (extra: object) =>
      requisitosVisita(visitaEsquema.parse(visitaCompleta(extra)), ctx)
        .filter(x => !x.ok)
        .map(x => x.campo);
    expect(falta({})).toEqual([]);
    expect(
      falta({ tiene_potencial: 'SI', alimentado_acometida: null }),
    ).toEqual([
      'pot_cantidad',
      'fase_conexion',
      'pot_pararrayos',
      'pot_cuchilla',
      'ater_pot_state',
    ]);
    // Cambio de baterías: la batería y su cantidad se piden en la sección 4 (no en Materiales).
    expect(falta({ cambio_baterias: 'SI' })).toEqual(['baterias']);
    expect(
      falta({
        cambio_baterias: 'SI',
        materiales: [
          {
            codigo: '70254',
            desc: 'BATERIA DE 12 V 4.5 AH',
            unidad: 'UN',
            cant: null,
            motivo: null,
            bateria: true,
          },
        ],
      }),
    ).toEqual(['bateria.0.cant']);
    // Una inspección de una versión anterior (en cola) trae solo el tipo: se acepta.
    expect(falta({ cambio_baterias: 'SI', tipo_bateria: '12V/ 12AH' })).toEqual(
      [],
    );
    expect(falta({ has_modem1: 'SI', antena_modem1: 'EXTERNA' })).toEqual([
      'tipo_modem1',
      'serie_modem1',
      'tipo_antena1',
      'tec_modem1',
    ]);
    expect(falta({ marca_reconectador: 'COOPER' })).toEqual([
      'proview_control',
      'term_sens_v',
      'mangu_sens_v',
      'term_mangu_aux',
      'mangu_aux',
    ]);
    expect(falta({ gabinete: 'NOK' })).toEqual(['obs_estado_fisico']);
    expect(falta({ alarma_presente: 'SI' })).toEqual(['desc_alarma']);
    // Monofásico: IB e IC no aplican.
    expect(falta({ tipo_recon: '1F', corr_ib: null, corr_ic: null })).toEqual(
      [],
    );
    // Coordenadas invertidas.
    expect(falta({ latitud: -88.0167, longitud: 15.5169 })).toEqual([
      'latitud',
      'longitud',
    ]);
  });
});

describe('ver las visitas', () => {
  it('sin permiso de consultar cada quien ve solo las suyas; el supervisor ve todas', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const ana = await t.crearUsuario('ana', 'tecnico');
    const sup = await t.crearUsuario('carla', 'supervisor');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    await registrar(ana.cookie, { visita_num: 'HV-20261101-090000' });
    expect(
      (await t.pedir('GET', '/api/v1/visitas/mios', { cookie: beto.cookie }))
        .datos.rowCount,
    ).toBe(1);
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: beto.cookie }))
        .status,
    ).toBe(200);
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: ana.cookie }))
        .status,
    ).toBe(404);
    const todas = await t.pedir('GET', '/api/v1/visitas?q=BER', {
      cookie: sup.cookie,
    });
    expect(todas.datos.rowCount).toBe(2);
    const det = await t.pedir('GET', `/api/v1/visitas/${id}`, {
      cookie: sup.cookie,
    });
    expect(det.datos.datos).toMatchObject({
      has_modem1: 'NO',
      personal: [{ nombre: 'Mauricio Cerros' }],
    });
  });

  it('quien figura en el personal también la ve (lista, detalle y PDF), pero no sube archivos', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const ana = await t.crearUsuario('ana', 'tecnico');
    const luis = await t.crearUsuario('luis', 'tecnico');
    const personal = [
      { usuario_id: beto.id, nombre: 'Nombre beto', cargo: 'Técnico SCADA' },
      { usuario_id: ana.id, nombre: 'Nombre ana', cargo: null },
    ];
    const id = (await registrar(beto.cookie, { personal })).datos.visita.id;
    await t.pedir('PUT', `/api/v1/visitas/${id}/pdf`, {
      cookie: beto.cookie,
      binario: PDF,
      headers: { 'Content-Type': 'application/pdf' },
    });
    // Ana participó: la ve en su lista, en el detalle y descarga el PDF.
    expect(
      (await t.pedir('GET', '/api/v1/visitas/mios', { cookie: ana.cookie }))
        .datos.rowCount,
    ).toBe(1);
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: ana.cookie }))
        .status,
    ).toBe(200);
    expect(
      (
        await t.pedir('GET', `/api/v1/visitas/${id}/pdf`, {
          cookie: ana.cookie,
        })
      ).status,
    ).toBe(200);
    // Pero los archivos los sube solo quien la registró.
    const foto = await t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1`, {
      cookie: ana.cookie,
      binario: JPEG,
      headers: { 'Content-Type': 'image/jpeg' },
    });
    expect(foto.status).toBe(403);
    // Luis no participó: no la ve.
    expect(
      (await t.pedir('GET', '/api/v1/visitas/mios', { cookie: luis.cookie }))
        .datos.rowCount,
    ).toBe(0);
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: luis.cookie }))
        .status,
    ).toBe(404);
  });

  it('cada inspección lleva su equipo y la lista se filtra por equipo, zona y circuito', async () => {
    const sup = await t.crearUsuario('sara', 'supervisor');
    await registrar(sup.cookie);
    // Una de la versión anterior (sin fila de registro): se lee como restaurador.
    await t.DB.prepare(
      "INSERT INTO registros (visita_num, fecha_visita, zona, circuito) VALUES ('HV-VIEJA', '2026-01-01', 'NORTE', 'L-501')",
    ).run();
    const lista = async (filtros: string) =>
      (
        await t.pedir('GET', `/api/v1/visitas${filtros}`, {
          cookie: sup.cookie,
        })
      ).datos;
    const todas = await lista('');
    expect(todas.data.map((f: { equipo: string }) => f.equipo)).toEqual([
      'restaurador',
      'restaurador',
    ]);
    expect((await lista('?equipo=restaurador')).rowCount).toBe(2);
    expect(
      (await lista('?circuitos=l-501')).data.map(
        (f: { visita_num: string }) => f.visita_num,
      ),
    ).toEqual(['HV-VIEJA']);
    // Varios circuitos a la vez.
    expect((await lista('?circuitos=L-501,ber-l207')).rowCount).toBe(2);
    expect(
      (await lista('?zona=norte')).data.map(
        (f: { visita_num: string }) => f.visita_num,
      ),
    ).toEqual(['HV-VIEJA']);
    // Varias zonas a la vez (la de la visita de datos de prueba y NORTE).
    expect((await lista('?zona=norte,zona-que-no-existe')).rowCount).toBe(1);
    // Un valor que no está en la lista se ignora.
    expect((await lista('?equipo=otro')).rowCount).toBe(2);
  });

  it('exporta a CSV con permiso de exportar', async () => {
    const sup = await t.crearUsuario('carla', 'supervisor');
    await registrar(sup.cookie);
    const csv = await t.pedir('GET', '/api/v1/visitas/exportar', {
      cookie: sup.cookie,
    });
    expect(csv.status).toBe(200);
    expect(csv.headers.get('Content-Type')).toMatch(/text\/csv/);
    expect(String(csv.datos)).toContain('HV-20261101-080000');
  });
});

describe('eliminar inspecciones (permiso Eliminar)', () => {
  it('solo con el permiso; queda oculta en todas partes pero guardada con quién, cuándo y el motivo', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const sup = await t.crearUsuario('sara', 'supervisor');
    const tec = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(tec.cookie)).datos.visita.id as number;
    const eliminar = (cookie: string, cuerpo: object) =>
      t.pedir('POST', `/api/v1/visitas/${id}/eliminar`, { cookie, cuerpo });
    // El supervisor y el técnico no tienen el permiso; sin motivo no se elimina.
    expect((await eliminar(sup.cookie, { motivo: 'x' })).status).toBe(403);
    expect((await eliminar(tec.cookie, { motivo: 'x' })).status).toBe(403);
    expect((await eliminar(admin.cookie, { motivo: '  ' })).status).toBe(400);
    expect(
      (await eliminar(admin.cookie, { motivo: 'Inspección de prueba' })).status,
    ).toBe(200);
    // Ya no aparece: lista, propias, detalle, PDF y CSV.
    expect(
      (await t.pedir('GET', '/api/v1/visitas', { cookie: sup.cookie })).datos
        .rowCount,
    ).toBe(0);
    expect(
      (await t.pedir('GET', '/api/v1/visitas/mios', { cookie: tec.cookie }))
        .datos.rowCount,
    ).toBe(0);
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: admin.cookie }))
        .status,
    ).toBe(404);
    expect(
      (
        await t.pedir('GET', `/api/v1/visitas/${id}/pdf`, {
          cookie: admin.cookie,
        })
      ).status,
    ).toBe(404);
    expect(
      String(
        (
          await t.pedir('GET', '/api/v1/visitas/exportar', {
            cookie: admin.cookie,
          })
        ).datos,
      ),
    ).not.toContain('HV-20261101-080000');
    // Pero sigue en la base, con el registro de quién, cuándo y por qué.
    const fila = await t.DB.prepare(
      'SELECT eliminada_por, eliminada_en, motivo_eliminacion FROM visitas_registro WHERE registro_id = ?',
    )
      .bind(id)
      .first();
    expect(fila).toEqual({
      eliminada_por: admin.id,
      eliminada_en: t.reloj.ahora,
      motivo_eliminacion: 'Inspección de prueba',
    });
    expect(
      await t.DB.prepare('SELECT 1 FROM registros WHERE id = ?')
        .bind(id)
        .first(),
    ).not.toBeNull();
    const aud = await t.DB.prepare(
      "SELECT accion FROM auditoria WHERE entidad = 'visita' AND accion = 'eliminar'",
    ).first();
    expect(aud).toEqual({ accion: 'eliminar' });
  });

  it('también elimina inspecciones de la versión anterior (sin fila de registro)', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    const r = await t.DB.prepare(
      "INSERT INTO registros (visita_num, fecha_visita) VALUES ('HV-VIEJA', '2026-01-01') RETURNING id",
    ).first<{ id: number }>();
    expect(
      (
        await t.pedir('POST', `/api/v1/visitas/${r!.id}/eliminar`, {
          cookie: admin.cookie,
          cuerpo: { motivo: 'Prueba' },
        })
      ).status,
    ).toBe(200);
    expect(
      (await t.pedir('GET', '/api/v1/visitas', { cookie: admin.cookie })).datos
        .rowCount,
    ).toBe(0);
  });
});

describe('fotos originales y PDF (E2, E3)', () => {
  it('solo quien registró sube fotos; se sirven solo a quien puede ver la visita', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const ana = await t.crearUsuario('ana', 'tecnico');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    const subir = (cookie: string, orden = 1) =>
      t.pedir('PUT', `/api/v1/visitas/${id}/fotos/${orden}?obs=Placa`, {
        cookie,
        binario: JPEG,
      });
    expect((await subir(ana.cookie)).status).toBe(404);
    expect((await subir(beto.cookie, 5)).status).toBe(400);
    expect((await subir(beto.cookie)).status).toBe(201);
    // Reenviar la misma foto la reemplaza (no duplica).
    expect((await subir(beto.cookie)).status).toBe(201);
    expect(
      (await t.DB.prepare('SELECT COUNT(*) AS n FROM registros_fotos').first<{
        n: number;
      }>())!.n,
    ).toBe(1);
    expect([...t.ARCHIVOS.objetos.keys()]).toEqual([
      'fotos/HV-20261101-080000/1.jpg',
    ]);
    const foto = await t.pedir('GET', `/api/v1/visitas/${id}/fotos/1`, {
      cookie: beto.cookie,
    });
    expect(foto.status).toBe(200);
    expect(foto.headers.get('Cache-Control')).toMatch(/private/);
    expect(
      (
        await t.pedir('GET', `/api/v1/visitas/${id}/fotos/1`, {
          cookie: ana.cookie,
        })
      ).status,
    ).toBe(404);
  });

  it('la copia reducida sube antes que el original y es la que se muestra (E2)', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    const copia = (binario: Uint8Array) =>
      t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1/copia?obs=Placa`, {
        cookie: beto.cookie,
        binario,
      });
    const detalle = async () =>
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: beto.cookie }))
        .datos.fotos;
    const original = () =>
      t.pedir('GET', `/api/v1/visitas/${id}/fotos/1`, { cookie: beto.cookie });
    // Solo JPEG.
    expect(
      (await copia(new TextEncoder().encode('no es una imagen'))).status,
    ).toBe(415);
    // Primero la copia (envío: registro → copias → originales): la foto ya se ve, sin original.
    expect((await copia(JPEG)).status).toBe(201);
    expect(await detalle()).toMatchObject([
      { orden: 1, copia: true, original: false, observacion: 'Placa' },
    ]);
    const r = await t.pedir('GET', `/api/v1/visitas/${id}/fotos/1/copia`, {
      cookie: beto.cookie,
    });
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('image/jpeg');
    expect((await original()).status).toBe(404);
    // Llega el original: conserva la copia y la observación.
    await t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1?obs=Placa`, {
      cookie: beto.cookie,
      binario: JPEG,
    });
    expect(await detalle()).toMatchObject([
      { orden: 1, copia: true, original: true, observacion: 'Placa' },
    ]);
    expect((await original()).status).toBe(200);
    expect([...t.ARCHIVOS.objetos.keys()].sort()).toEqual([
      'fotos/HV-20261101-080000/1-copia.jpg',
      'fotos/HV-20261101-080000/1.jpg',
    ]);
    // Reintentos (copia u original otra vez) no duplican.
    expect((await copia(JPEG)).status).toBe(201);
    expect((await detalle()).length).toBe(1);
  });

  it('una foto de una versión anterior (solo original) no tiene copia', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    await t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1`, {
      cookie: beto.cookie,
      binario: JPEG,
    });
    expect(
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: beto.cookie }))
        .datos.fotos,
    ).toMatchObject([{ copia: false, original: true }]);
    expect(
      (
        await t.pedir('GET', `/api/v1/visitas/${id}/fotos/1/copia`, {
          cookie: beto.cookie,
        })
      ).status,
    ).toBe(404);
  });

  it('valida el formato de la foto por su contenido', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    const r = await t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1`, {
      cookie: beto.cookie,
      binario: new TextEncoder().encode('no soy una foto'),
    });
    expect(r.status).toBe(415);
  });

  it('archiva el PDF de la ficha y lo sirve con sesión', async () => {
    const beto = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(beto.cookie)).datos.visita.id;
    expect(
      (
        await t.pedir('PUT', `/api/v1/visitas/${id}/pdf`, {
          cookie: beto.cookie,
          binario: JPEG,
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await t.pedir('PUT', `/api/v1/visitas/${id}/pdf`, {
          cookie: beto.cookie,
          binario: PDF,
        })
      ).status,
    ).toBe(201);
    const det = await t.pedir('GET', `/api/v1/visitas/${id}`, {
      cookie: beto.cookie,
    });
    expect(det.datos.tiene_pdf).toBe(true);
    const pdf = await t.pedir('GET', `/api/v1/visitas/${id}/pdf`, {
      cookie: beto.cookie,
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('Content-Type')).toBe('application/pdf');
    expect((await t.pedir('GET', `/api/v1/visitas/${id}/pdf`)).status).toBe(
      401,
    );
  });
});

describe('contrato de la API (lineamientos §8)', () => {
  it('lista paginada, DTO directo, errores [{ message }] y la hora en X-Servidor-Ahora', async () => {
    const sup = await t.crearUsuario('sara', 'supervisor');
    const creada = await registrar(sup.cookie);
    expect(creada.headers.get('X-Servidor-Ahora')).toBe(t.reloj.ahora);
    const lista = await t.pedir('GET', '/api/v1/visitas?page=1&pageSize=10', {
      cookie: sup.cookie,
    });
    expect(Object.keys(lista.datos).sort()).toEqual([
      'currentPage',
      'data',
      'pageCount',
      'pageSize',
      'rowCount',
    ]);
    expect(lista.datos).toMatchObject({
      currentPage: 1,
      pageCount: 1,
      pageSize: 10,
      rowCount: 1,
    });
    // Lectura de un registro: el DTO sin envoltorio.
    const detalle = await t.pedir(
      'GET',
      `/api/v1/visitas/${lista.datos.data[0].id}`,
      { cookie: sup.cookie },
    );
    expect(detalle.datos.visita_num).toBe('HV-20261101-080000');
    // Validación: 400 con una lista de mensajes.
    const mala = await t.pedir('POST', '/api/v1/visitas', {
      cookie: sup.cookie,
      cuerpo: { visita_num: 'x' },
    });
    expect(mala.status).toBe(400);
    expect(Array.isArray(mala.datos) && typeof mala.datos[0].message).toBe(
      'string',
    );
  });
});

describe('cambio de baterías (la batería se anota una sola vez)', () => {
  const bateria = (cant: number) => ({
    codigo: '70073',
    desc: 'BATERIAS DE 12 V, 12 AH',
    unidad: 'UN',
    cant,
    motivo: null,
    bateria: true,
  });
  const cable = {
    codigo: '180005',
    desc: 'CABLE UTP',
    unidad: 'M',
    cant: 3,
    motivo: null,
  };

  it('la batería queda como material y de ella sale «Batería instalada»', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    const r = await registrar(tec.cookie, {
      cambio_baterias: 'SI',
      materiales: [bateria(2), cable],
    });
    expect(r.status).toBe(201);
    const d = (
      await t.pedir('GET', `/api/v1/visitas/${r.datos.visita.id}`, {
        cookie: tec.cookie,
      })
    ).datos.datos;
    expect(d.tipo_bateria).toBe('BATERIAS DE 12 V, 12 AH');
    expect(d.materiales).toMatchObject([
      { desc: 'BATERIAS DE 12 V, 12 AH', cant: 2, bateria: true },
      { desc: 'CABLE UTP' },
    ]);
  });

  it('con «NO» no quedan baterías en los materiales', async () => {
    const tec = await t.crearUsuario('beto', 'tecnico');
    const r = await registrar(tec.cookie, {
      cambio_baterias: 'NO',
      materiales: [bateria(2), cable],
    });
    const d = (
      await t.pedir('GET', `/api/v1/visitas/${r.datos.visita.id}`, {
        cookie: tec.cookie,
      })
    ).datos.datos;
    expect(d.tipo_bateria).toBeNull();
    expect(d.materiales.map((m: { desc: string }) => m.desc)).toEqual([
      'CABLE UTP',
    ]);
  });

  it('las baterías del formulario son los materiales del grupo «Baterías» (por su código)', async () => {
    const admin = await t.crearUsuario('ana', 'admin');
    await t.DB.prepare(
      "INSERT INTO materiales (codigo, nombre, unidad, activo, grupo_id) VALUES ('70073', 'BATERIAS DE 12 V, 12 AH', 'UN', 1, (SELECT id FROM grupos_material WHERE codigo = 'baterias')), ('180005', 'CABLE UTP', 'M', 1, NULL)",
    ).run();
    const cat = (
      await t.pedir('GET', '/api/v1/catalogos/visita', { cookie: admin.cookie })
    ).datos;
    expect(
      cat.materiales.map((m: { nombre: string; grupo: string | null }) => [
        m.nombre,
        m.grupo,
      ]),
    ).toEqual([
      ['BATERIAS DE 12 V, 12 AH', 'baterias'],
      ['CABLE UTP', null],
    ]);
    // Grupos: el código sale del nombre y no cambia; «Baterías» se puede renombrar, no desactivar.
    const red = await t.pedir('POST', '/api/v1/catalogos/grupos', {
      cookie: admin.cookie,
      cuerpo: { nombre: 'Red y datos' },
    });
    expect(red.datos).toMatchObject({
      codigo: 'red_y_datos',
      nombre: 'Red y datos',
    });
    const grupos = (
      await t.pedir('GET', '/api/v1/catalogos/grupos', { cookie: admin.cookie })
    ).datos.data;
    const bat = grupos.find((g: { codigo: string }) => g.codigo === 'baterias');
    expect(
      (
        await t.pedir('PATCH', `/api/v1/catalogos/grupos/${bat.id}`, {
          cookie: admin.cookie,
          cuerpo: { nombre: 'Baterías', activo: false },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await t.pedir('PATCH', `/api/v1/catalogos/grupos/${bat.id}`, {
          cookie: admin.cookie,
          cuerpo: { nombre: 'Baterías de control' },
        })
      ).datos,
    ).toMatchObject({ codigo: 'baterias', nombre: 'Baterías de control' });
    // El material muestra el nombre de su grupo en la administración.
    const mats = (
      await t.pedir('GET', '/api/v1/catalogos/materiales', {
        cookie: admin.cookie,
      })
    ).datos.data;
    expect(
      mats.find((m: { codigo: string }) => m.codigo === '70073').grupo,
    ).toBe('Baterías de control');
  });
});

describe('editar inspecciones (permiso Editar)', () => {
  /** Registra con una foto y devuelve el id y lo que el detalle muestra. */
  async function preparar() {
    const admin = await t.crearUsuario('ana', 'admin');
    const sup = await t.crearUsuario('sara', 'supervisor');
    const tec = await t.crearUsuario('beto', 'tecnico');
    const id = (await registrar(tec.cookie)).datos.visita.id as number;
    await t.pedir('PUT', `/api/v1/visitas/${id}/fotos/1?obs=Placa`, {
      cookie: tec.cookie,
      binario: JPEG,
    });
    const detalle = async () =>
      (await t.pedir('GET', `/api/v1/visitas/${id}`, { cookie: admin.cookie }))
        .datos;
    return { admin, sup, tec, id, detalle };
  }
  const editar = (cookie: string, id: number, cuerpo: object) =>
    t.pedir('PUT', `/api/v1/visitas/${id}`, { cookie, cuerpo });

  it('solo con el permiso; guarda los cambios, quién y cuándo, y el historial con el motivo', async () => {
    const { admin, sup, tec, id, detalle } = await preparar();
    const antes = await detalle();
    expect(antes.editado_en).toBeNull();
    const cuerpo = {
      // El folio, la firma y las fotos no se editan aunque lleguen distintos.
      datos: visitaCompleta({
        visita_num: 'HV-20261101-090000',
        medicion_ac: 121.5,
        zona: 'Occidente',
        firma_img: null,
        num_fotos: 0,
      }),
      observaciones: [{ orden: 1, observacion: 'Placa del equipo' }],
      motivo: 'Lectura mal digitada',
      version: antes.version,
    };
    expect((await editar(sup.cookie, id, cuerpo)).status).toBe(403);
    expect((await editar(tec.cookie, id, cuerpo)).status).toBe(403);
    expect(
      (await editar(admin.cookie, id, { ...cuerpo, motivo: ' ' })).status,
    ).toBe(400);
    t.avanzar(60_000);
    const r = await editar(admin.cookie, id, cuerpo);
    expect(r.status).toBe(200);
    expect(r.datos).toMatchObject({
      visita_num: 'HV-20261101-080000',
      editado_por: 'Nombre ana',
      editado_en: t.reloj.ahora,
      fotos: [{ orden: 1, observacion: 'Placa del equipo' }],
    });
    expect(r.datos.version).not.toBe(antes.version);
    expect(antes.ediciones).toBe(0);
    expect(r.datos.ediciones).toBe(1);
    expect(r.datos.datos).toMatchObject({
      medicion_ac: 121.5,
      zona: 'Occidente',
      num_fotos: 1,
    });
    expect(r.datos.datos.firma_img).toBe(antes.datos.firma_img);
    // Historial: lo mismo que se vio al confirmar.
    const h = await t.pedir('GET', `/api/v1/visitas/${id}/historial`, {
      cookie: admin.cookie,
    });
    expect(h.datos).toEqual([
      {
        fecha: t.reloj.ahora,
        usuario: 'Nombre ana',
        motivo: 'Lectura mal digitada',
        cambios: [
          {
            campo: 'zona',
            seccion: 0,
            etiqueta: 'Zona',
            antes: 'Noroccidente',
            despues: 'Occidente',
          },
          {
            campo: 'medicion_ac',
            seccion: 3,
            etiqueta: 'Medición AC',
            antes: '120',
            despues: '121.5',
          },
          {
            campo: 'foto.1',
            seccion: 6,
            etiqueta: 'Observación de la foto 1',
            antes: 'Placa',
            despues: 'Placa del equipo',
          },
        ],
      },
    ]);
    expect(
      (
        await t.pedir('GET', `/api/v1/visitas/${id}/historial`, {
          cookie: sup.cookie,
        })
      ).status,
    ).toBe(403);
    const audit = await t.DB.prepare(
      "SELECT evento FROM auditoria WHERE accion = 'editar' AND entidad = 'visita'",
    ).first<{ evento: string }>();
    expect(audit!.evento).toBe('InspeccionEditada');
  });

  it('no pisa la edición de otra persona, ni guarda si no hay cambios', async () => {
    const { admin, id, detalle } = await preparar();
    const v = await detalle();
    const base = {
      datos: visitaCompleta(),
      observaciones: [],
      motivo: 'Corrección',
      version: v.version,
    };
    expect((await editar(admin.cookie, id, base)).status).toBe(400);
    t.avanzar(60_000);
    expect(
      (
        await editar(admin.cookie, id, {
          ...base,
          datos: visitaCompleta({ zona: 'Occidente' }),
        })
      ).status,
    ).toBe(200);
    // Con la versión de antes (otra pestaña abierta antes de la edición): 409.
    expect(
      (
        await editar(admin.cookie, id, {
          ...base,
          datos: visitaCompleta({ zona: 'Centro' }),
        })
      ).status,
    ).toBe(409);
  });

  it('dos ediciones a la vez de la misma versión: solo una se guarda (condición en el SQL)', async () => {
    const { admin, id, detalle } = await preparar();
    const v = await detalle();
    const con = (zona: string) =>
      editar(admin.cookie, id, {
        datos: { ...v.datos, zona },
        observaciones: [],
        motivo: 'Corrección',
        version: v.version,
      });
    t.avanzar(60_000);
    // Misma persona, mismo milisegundo: la marca de cada edición las distingue.
    const r = await Promise.all([con('Occidente'), con('Centro')]);
    expect(r.map(x => x.status).sort()).toEqual([200, 409]);
    expect(r.find(x => x.status === 409)!.datos[0].message).toMatch(
      /Otro usuario actualizó/,
    );
    // Una sola edición en el historial y los datos de la que ganó.
    const ganadora = r.find(x => x.status === 200)!.datos;
    expect(ganadora.ediciones).toBe(1);
    expect((await detalle()).datos.zona).toBe(ganadora.datos.zona);
  });

  it('exige completo solo lo de las secciones que cambiaron', async () => {
    const { admin, id, detalle } = await preparar();
    // Inspección antigua: le falta un dato que hoy se pide (Estado físico).
    await t.DB.prepare('UPDATE registros SET gabinete = NULL WHERE id = ?')
      .bind(id)
      .run();
    const v = await detalle();
    const editarCon = (extra: object) =>
      editar(admin.cookie, id, {
        datos: { ...v.datos, ...extra },
        observaciones: [],
        motivo: 'Corrección',
        version: v.version,
      });
    // Activar el módem 1 sin sus datos: falta en la sección que se editó.
    const r = await editarCon({ has_modem1: 'SI' });
    expect(r.status).toBe(400);
    expect(r.datos[0].message).toMatch(/Tipo módem 1/);
    expect(r.datos[0].faltantes).not.toContain('gabinete');
    // Cambiar otra sección no obliga a completar Estado físico.
    expect((await editarCon({ obs_generales: 'Revisado' })).status).toBe(200);
  });

  it('también edita inspecciones de la versión anterior (sin fila de registro)', async () => {
    const { admin, id, detalle } = await preparar();
    await t.DB.prepare('DELETE FROM visitas_registro WHERE registro_id = ?')
      .bind(id)
      .run();
    const v = await detalle();
    expect(v.version).toBe('original');
    const r = await editar(admin.cookie, id, {
      datos: { ...v.datos, obs_generales: 'Revisado' },
      observaciones: [],
      motivo: 'Corrección',
      version: v.version,
    });
    expect(r.status).toBe(200);
    expect(r.datos.editado_por).toBe('Nombre ana');
  });
});
