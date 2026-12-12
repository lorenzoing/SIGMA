# Incremento 014 · Módulo 1 completo en demostración

El primer nodo de DEMO apunta al nuevo módulo demo-m1-full y reto ch-demo-m1-full (v1), sin alterar las dos publicaciones antiguas ch-demo-01 ni sus intentos o XP. Se utiliza un identificador nuevo para que el historial anterior no impida las microinteracciones. El reto anterior queda en el catálogo histórico y ya no es el destino de ese nodo.

El banco nuevo es de demostración, independiente de las preguntas del piloto. Seis familias, dos variantes por familia, dos preguntas por nivel: reconocimiento, aplicación y argumentación. Nueva guía conceptual y tarjetas de ofertas cuyos datos son los de la variante; no muestran el precio final. La cabecera identifica el nivel actual. Las cuatro pausas usan el motor 012/013, con identificadores de modo demo y registro separado. El primer recorrido completo las presenta antes de nivel 1 y después de cada nivel; volver a jugar cambia variantes, no repite las pausas ya resueltas. No hay umbral de aciertos para avanzar.

El respaldo del catálogo DEMO incluye ahora las definiciones de microinteracciones, junto al banco y los módulos. Una caché previa a 014 puede mostrar el reto antiguo hasta que se actualice en línea. Para sincronizar pausas se requiere la migración 00800 del incremento 012 aplicada en Supabase. No se cambia SQL, se habilita el piloto ni se despliega.

## Prueba manual breve
Con 013 y 014 aplicados y el servidor local activo, recargar Ctrl+F5 e ingresar con una cuenta DEMO existente. Primer nodo: Porcentajes y descuentos. Comprobar las cuatro pausas, seis preguntas, guía, resultado, diario y repetición sin pausas. La prueba remota de microinteracciones requiere 00800. El registro de la prueba es DEMO, no evidencia de investigación.

## Informe TILG
86 pruebas Node aprobadas sobre la copia de desarrollo con fixture pedagógico 009. Comprobación de las claves de cálculo, selección de variantes, cuatro pausas y omisión, aislamiento de modo y respaldo del catálogo. Pendiente prueba integral en navegador y sincronización real. Los otros módulos siguen bloqueados.
