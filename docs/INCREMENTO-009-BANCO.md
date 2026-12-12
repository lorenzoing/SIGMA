# Incremento 009 · Banco pedagógico en revisión

El adaptador importa `SIGMA-BANCO-PEDAGOGICO-009.json` como borrador de práctica formativa. El catálogo de la aplicación solo carga para piloto el índice de títulos y objetivos, con los cinco módulos bloqueados. El banco completo se procesa en las pruebas locales. La aplicación no solicita ese archivo y descarta publicaciones marcadas como borrador. El banco DEMO y su historial permanecen en su propio modo.

El borrador completo se conserva fuera del repositorio público. Para ejecutar las comprobaciones pedagógicas, coloca el archivo de revisión autorizado en la raíz del proyecto. `npm test` identifica como omitidas las comprobaciones que requieren ese archivo cuando está ausente.

Para una futura publicación estática, el archivo fuente del borrador debe quedar fuera de los archivos servidos por GitHub Pages hasta su aprobación.

## Adaptación y trazabilidad

- Cada módulo se adapta a un reto con seis posiciones, dos por nivel en el orden del documento. La práctica de transferencia tiene una pauta explícita con las dos familias del tercer nivel y requiere haber completado antes la práctica ordinaria del mismo reto.
- El motor convierte dificultad 1, 2 y 3 en `basica`, `intermedia` y `avanzada` para seleccionar. La evidencia conserva también `sourceDifficulty`, el ID completo de origen, el ID corto de variante, el ID de familia y la versión original. Se admiten números y listas de números en los parámetros.
- Las guías se montan por módulo en el componente existente. Solo reciben el título y los textos conceptuales de la fuente. Las explicaciones específicas pertenecen a las variantes y se muestran después de responder.
- El tipo de intento se guarda en `responses` y se añade al CSV como `attempt_kind`. `first` indica que no hay una exposición anterior conocida, `retry` indica una exposición o intento anterior y `transfer` requiere una solicitud explícita. El historial anterior conserva sus valores sin clasificación retrospectiva.
- La primera selección puede usar cualquier variante. En los siguientes intentos se prefiere una variante sin exposición. Una vez vistas todas, se elige la menos reciente de la misma familia. Los intentos completados conservan su trazabilidad en el respaldo académico. Las exposiciones abandonadas guardan solo identificadores y tiempos en el navegador, separados por cuenta, modo y reto. Ese historial local no viaja a otros dispositivos.

## Revisión del contenido

- Se revisaron enunciados, distractores, claves y retroalimentación de las 60 variantes. Las pruebas reproducen las 20 claves numéricas y contrastan además las comparaciones de ofertas y figuras, y las probabilidades de opción múltiple.
- En `pil-m3-l1-f2` ambas variantes tienen la misma respuesta y letra. Cambiar los datos de las demás filas no permite distinguir la transferencia de recordar la respuesta.
- En `pil-m4-l3-f2` una variante pregunta por una unidad de superficie y otra por una unidad lineal. Comparten el contenido de unidades geométricas, con demandas distintas. Su equivalencia requiere revisión pedagógica.
- Los niveles conservan las competencias que declara la fuente. Reconocer no equivale siempre a interpretación, y el tercer nivel incluye ítems de interpretación. La práctica de transferencia se registra como actividad, sin atribuirle evidencia de transferencia ni tratar el banco como instrumento pretest o postest.

`npm test` aprobó 69 de 69 pruebas, incluidas la separación de modos, la selección de variantes y la clasificación de intentos.
