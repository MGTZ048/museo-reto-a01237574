// MODO DEMO del generador: se usa cuando todavía no hay llave de la API de Claude.
// Las 5 fichas son OBRAS DE EJEMPLO inventadas para enseñar cómo funciona la herramienta;
// no son obras ni datos reales del Museo Arocena.

export const FICHAS_DEMO = [
  {
    id: 'demo-1', ejemplo: true, nombre: 'Retrato de la dama del abanico (ejemplo)', autor: 'Autor de ejemplo A',
    anio: 'Siglo XIX (ejemplo)', sala: 'Sala 1', tipo: 'permanente', temporada: '',
    datos: 'FICHA DE EJEMPLO. Retrato de medio cuerpo de una mujer sentada que sostiene un abanico cerrado en la mano derecha. A su lado hay un jarrón con tres rosas. Lleva un anillo en la mano izquierda. Al fondo, una cortina roja.',
  },
  {
    id: 'demo-2', ejemplo: true, nombre: 'Bodegón con llaves (ejemplo)', autor: 'Autor de ejemplo B',
    anio: 'Siglo XVIII (ejemplo)', sala: 'Sala 2', tipo: 'permanente', temporada: '',
    datos: 'FICHA DE EJEMPLO. Naturaleza muerta sobre una mesa de madera: cuatro llaves doradas, una vela apagada y un reloj de bolsillo abierto cuyas manecillas marcan las 7 en punto.',
  },
  {
    id: 'demo-3', ejemplo: true, nombre: 'Paisaje con río y puente (ejemplo)', autor: 'Autor de ejemplo C',
    anio: 'Siglo XIX (ejemplo)', sala: 'Sala 3', tipo: 'permanente', temporada: '',
    datos: 'FICHA DE EJEMPLO. Paisaje con un río que pasa bajo un puente de piedra de cinco arcos. En el agua hay una barca con un remero. A la izquierda se ve un campanario.',
  },
  {
    id: 'demo-4', ejemplo: true, nombre: 'Escultura del lector (ejemplo)', autor: 'Autor de ejemplo D',
    anio: 'Siglo XX (ejemplo)', sala: 'Sala 4', tipo: 'temporal', temporada: '',
    datos: 'FICHA DE EJEMPLO. Escultura de una figura sentada que lee un libro abierto. En la base tiene grabada la inscripción "LVX", palabra latina que significa "luz".',
  },
  {
    id: 'demo-5', ejemplo: true, nombre: 'Mapa antiguo de la región (ejemplo)', autor: 'Autor de ejemplo E',
    anio: 'Siglo XVII (ejemplo)', sala: 'Sala 5', tipo: 'permanente', temporada: '',
    datos: 'FICHA DE EJEMPLO. Mapa dibujado a mano con una rosa de los vientos de ocho puntas; la letra N está pintada en dorado. Al este del mapa aparece dibujado un barco.',
  },
];

const A = (i, x) => ({
  obra_id: FICHAS_DEMO[i].id, obra: FICHAS_DEMO[i].nombre,
  lleva_a_id: FICHAS_DEMO[(i + 1) % 5].id, lleva_a: FICHAS_DEMO[(i + 1) % 5].nombre,
  falta_informacion: '', ...x,
});

export function rutaDemo({ modalidad = 'noche', dificultad = 'media', temporada = '' } = {}) {
  return {
    es_demo: true,
    titulo: 'La clave perdida (ruta de ejemplo)',
    modalidad, dificultad, temporada,
    advertencias: [
      'MODO DEMO: esta es una ruta de ejemplo ya hecha con 5 obras inventadas. Cuando se configure la llave de la API de Claude, la ruta se generará con las fichas reales que elijas.',
    ],
    obras: FICHAS_DEMO.map((f) => ({ id: f.id, nombre: f.nombre })),
    acertijos: [
      A(0, {
        tipo: 'observacion', minutos: 7, pieza: 'Letra C',
        texto: 'La dama guarda silencio, pero las flores hablan por ella. Cuenten las rosas de su jarrón y quítenle una: ese es el número de la sala donde los espera la siguiente pista.',
        respuesta: '2 (3 rosas − 1) → Sala 2, el Bodegón con llaves',
        pistas: ['Miren lo que hay junto a la dama, no a la dama.', 'Cuenten las flores del jarrón.', 'Hay 3 rosas; 3 − 1 = 2. Vayan a la Sala 2.'],
        dato_usado: '"A su lado hay un jarrón con tres rosas."',
      }),
      A(1, {
        tipo: 'codigo', minutos: 8, pieza: 'Letra L',
        texto: 'El tiempo se detuvo sobre esta mesa. Tomen la hora que marca el reloj y réstenle el número de llaves doradas. El resultado es la sala a la que deben ir.',
        respuesta: '3 (7 − 4) → Sala 3, el Paisaje con río y puente',
        pistas: ['Necesitan dos números que están sobre la mesa.', 'Uno lo da el reloj y el otro las llaves.', 'El reloj marca las 7 y hay 4 llaves: 7 − 4 = 3.'],
        dato_usado: '"Cuatro llaves doradas… un reloj de bolsillo… marcan las 7 en punto."',
      }),
      A(2, {
        tipo: 'acertijo', minutos: 8, pieza: 'Letra A',
        texto: 'Tengo arcos y no soy iglesia; el agua pasa bajo mí y nunca me mojo. Cuenten mis arcos y quítenle uno: en esa sala alguien lee sin descanso.',
        respuesta: '4 (5 arcos − 1) → Sala 4, la Escultura del lector',
        pistas: ['La adivinanza habla de algo que cruza el río.', 'Es el puente: cuenten sus arcos.', 'El puente tiene 5 arcos; 5 − 1 = 4.'],
        dato_usado: '"Un puente de piedra de cinco arcos."',
      }),
      A(3, {
        tipo: 'misterio', minutos: 8, pieza: 'Letra V',
        texto: 'El lector nunca levanta la vista, pero su base guarda una palabra que significa "luz". Cuenten sus letras y súmenle dos: en esa sala un mapa señala el norte en oro.',
        respuesta: '5 (3 letras de "LVX" + 2) → Sala 5, el Mapa antiguo',
        pistas: ['Busquen algo escrito en la escultura, sin tocarla.', 'La inscripción de la base es "LVX".', '"LVX" tiene 3 letras; 3 + 2 = 5.'],
        dato_usado: '"En la base tiene grabada la inscripción \'LVX\'… significa \'luz\'."',
      }),
      A(4, {
        tipo: 'observacion', minutos: 7, pieza: 'Letra E',
        texto: 'Los vientos del mapa soplan desde varias direcciones. Cuenten las puntas de la rosa de los vientos y divídanlas entre ocho: en esa sala una dama espera con su abanico cerrado.',
        respuesta: '1 (8 puntas ÷ 8) → Sala 1, el Retrato de la dama del abanico',
        pistas: ['Busquen la estrella que indica los puntos cardinales.', 'Cuenten las puntas de la rosa de los vientos.', 'Tiene 8 puntas; 8 ÷ 8 = 1.'],
        dato_usado: '"Una rosa de los vientos de ocho puntas."',
      }),
    ],
    secreto_final: {
      instrucciones: 'Cada acertijo resuelto entrega una letra: C, L, A, V y E. Al final, cada equipo ordena sus 5 letras.',
      acertijo: 'Todo secreto tiene una, todo cofre la necesita y ustedes la juntaron letra por letra. ¿Qué palabra forman?',
      respuesta: 'CLAVE',
      minutos: 6,
    },
  };
}

// Tres propuestas de ejemplo para una obra, armadas solo con los campos de su ficha
export function sueltoDemo(ficha, siguiente) {
  const destino = siguiente ? `${siguiente.sala || siguiente.nombre}` : null;
  const falta = [];
  if (!ficha.sala) falta.push('la sala');
  if (!ficha.autor) falta.push('el autor');
  if (!ficha.anio) falta.push('el año');
  const nota = falta.length ? `La ficha no indica ${falta.join(', ')}.` : '';
  return {
    advertencias: ['MODO DEMO: estas propuestas son plantillas armadas con los campos de la ficha. Con la llave de la API de Claude, la IA las escribe a partir de los datos históricos.'],
    propuestas: [
      {
        tipo: 'observacion', minutos: 6,
        texto: `Encuentren la obra "${ficha.nombre}". Lean con atención su cédula, sin tocarla. ${destino ? `Su siguiente destino es la ${destino}.` : '¿Quién la creó?'}`,
        respuesta: destino || ficha.autor || '(falta el autor en la ficha)',
        pistas: ['Busquen la cédula junto a la obra.', 'El dato está escrito, no escondido.', destino ? `Vayan a la ${destino}.` : `Es ${ficha.autor || '…'}`],
        dato_usado: destino ? `Sala de la siguiente obra: ${destino}` : `Autor: ${ficha.autor || '—'}`,
        falta_informacion: destino ? '' : (ficha.autor ? '' : 'La ficha no indica el autor.'),
      },
      {
        tipo: 'codigo', minutos: 8,
        texto: `El año de "${ficha.nombre}" esconde un código. Escriban sus cifras de atrás hacia adelante.`,
        respuesta: ficha.anio ? String(ficha.anio).replace(/\D/g, '').split('').reverse().join('') || '(el año no tiene cifras)' : '(falta el año en la ficha)',
        pistas: ['El código está en la fecha de la obra.', 'Inviertan el orden de las cifras.', `El año es ${ficha.anio || '…'}.`],
        dato_usado: `Año: ${ficha.anio || '—'}`,
        falta_informacion: ficha.anio && /\d/.test(ficha.anio) ? '' : 'La ficha no tiene un año con cifras.',
      },
      {
        tipo: 'misterio', minutos: 7,
        texto: `Alguien dejó un mensaje: "Me encontrarás en ${ficha.sala || 'una sala del museo'}, donde ${ficha.autor || 'un artista'} dejó su huella". ¿De qué obra habla?`,
        respuesta: ficha.nombre,
        pistas: [`Busquen en ${ficha.sala || 'las salas'}.`, `Es una obra de ${ficha.autor || 'autor no indicado'}.`, `Es "${ficha.nombre}".`],
        dato_usado: `Sala y autor: ${ficha.sala || '—'} · ${ficha.autor || '—'}`,
        falta_informacion: nota,
      },
    ],
  };
}
