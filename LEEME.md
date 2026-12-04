# Pastor Virtual para TikTok LIVE

Un pastor habla en tu TikTok LIVE. Está en un escenario de iglesia con luces, detrás de un atril de acrílico con micrófono. Lee los comentarios, regalos, likes y seguidores en tiempo real, y responde en voz alta a cada persona por su nombre. Ora por las peticiones, agradece los regalos pidiendo a todos que oren por quien regaló, predica sermones por partes y anima al público a participar.

El "cerebro" es propio: temas, versículos, valores, oraciones y sermones guardados en la carpeta `data`. **La IA es opcional y solo entra en casos especiales** (ver punto 8).

```
TikTok LIVE ──(Tik.Tools con tu key)──► servidor ──► cerebro bíblico propio
                                           │
                     Panel de control ◄────┼────► Escenario (lo que se transmite)
```

## 0. Dos formas de usarlo

- **Programa para la computadora:** haz doble clic en **Iniciar Pastor (Windows).bat**, o en **Iniciar Pastor (Mac).command** si usas Mac. La primera vez instala lo necesario y luego abre el panel solo. Es la versión más completa.
- **Versión web con enlace (computadora y Android, sin instalar nada):** está en la carpeta **Pastor web**. Entra a https://app.netlify.com/drop y arrastra esa carpeta. Netlify te da un enlace que abres en cualquier navegador, incluido el teléfono. Crea una cuenta gratis en Netlify para que el enlace no se borre. En esa versión, el panel se abre con el botón ⚙ de la esquina inferior derecha. El botón se esconde solo para que no salga en la transmisión; vuelve a aparecer si tocas la pantalla.

## 1. Lo que necesitas

- Una computadora con **Node.js 18 o más nuevo** (https://nodejs.org).
- Una **API key de Tik.Tools** (https://tik.tools) para leer los comentarios. Tiene una prueba gratis de 7 días.
- **El video o la foto del pastor** (ver punto 4). Es lo que hace que se vea como una persona real.

## 2. Instalar (una sola vez)

En una terminal, dentro de esta carpeta:

```
npm install
npm start
```

La terminal muestra dos direcciones:

- **Escenario:** http://localhost:3000 → lo que se transmite.
- **Panel:** http://localhost:3000/panel → desde donde controlas todo. Lo puedes abrir también en el teléfono si está en el mismo wifi.

## 3. Conectar el live (panel → Puente con TikTok)

1. Escribe tu usuario de TikTok y pega tu key de Tik.Tools.
2. Inicia tu LIVE en TikTok.
3. Pulsa **Conectar al live**. El punto de arriba se pone verde.

Para probar sin estar en vivo, pulsa **Probar con comentarios simulados**.

## 4. El pastor: que se vea humano

El escenario muestra **una persona real en video**. Hay dos formas de tenerlo:

**A. Grabar a una persona (lo más realista).** Graba a un hermano de la iglesia vestido de pastor, con su micrófono en la mano, frente a una **pantalla o tela verde** bien iluminada. Haz dos videos cortos, de 10 a 30 segundos, en vertical:

- **Reposo:** escuchando, asintiendo, sonriendo, mirando a la cámara.
- **Hablando:** predicando con gestos y moviendo la boca, sin sonido.

**B. Generar el video con una herramienta de avatares** (HeyGen, D-ID, Synthesia u otra). Usa un presentador con fondo verde y exporta los dos videos igual que arriba.

Luego, en **panel → Avatar del pastor y escenario**:

1. Sube el video de **reposo** y el de **hablando**. También sirve una sola foto (PNG sin fondo o con fondo verde); en ese caso el pastor se mueve suavemente.
2. Deja activado **Quitar pantalla verde** y ajusta la **sensibilidad** hasta que el borde se vea limpio.
3. Ajusta **tamaño**, **posición** y **altura** para que quede detrás del atril.
4. El **atril de acrílico** y el **micrófono** se pueden activar o quitar.
5. Si quieres, sube una foto o un video de **tu propia iglesia** como fondo.

Mientras el pastor habla se muestra el video "hablando", y cuando calla vuelve al de "reposo".

## 4b. Pastor con fotos PNG (poses)

En vez de video, puedes subir fotos PNG **sin fondo** del mismo pastor, con el mismo encuadre:

- Normal con la boca cerrada (la única obligatoria) y normal con la boca abierta.
- Ojos cerrados, para el parpadeo.
- Sonriendo.
- Con la Biblia, con la boca cerrada y abierta.
- Orando con las manos juntas, con la boca cerrada y abierta.

El escenario mueve la boca alternando las fotos mientras habla y parpadea solo. Cuando predica sale con la Biblia, cuando ora junta las manos y al terminar sonríe.

**Cómo crearlas con ChatGPT u otra herramienta de imágenes:** primero pide la foto base. Por ejemplo: *"Foto realista de un pastor latino de 50 años, traje oscuro, micrófono de mano, de la cintura para arriba, mirando a la cámara, fondo transparente, formato vertical"*. Después pide cada variante sobre esa misma imagen: *"La misma imagen, idéntica, solo con la boca abierta como hablando"*, y así con cada pose. Revisa que todas tengan el mismo tamaño y la misma posición; si una se mueve, el cambio se nota.

## 5. Transmitir

**Desde la computadora con TikTok LIVE Studio**

1. En el panel pulsa **Abrir escenario para transmitir** y toca **Empezar** (activa la voz).
2. En LIVE Studio: **Agregar fuente → Captura de ventana** y elige esa ventana. Agrega también el **audio del sistema** para que se escuche la voz.

**Desde el teléfono**

1. Abre la dirección del escenario que muestra la terminal (http://192.168.x.x:3000) en el teléfono, conectado al mismo wifi, y toca **Empezar**.
2. En TikTok usa **LIVE → Compartir pantalla** con el escenario abierto y el volumen alto.

## 6. El cerebro del pastor

- **Regalos:** da las gracias por nombre e invita a todos a escribir amén y a orar por esa persona.
- **Peticiones de oración:** detecta el tema (salud, familia, trabajo, ansiedad, tristeza, duelo, perdón, salvación, adicciones, hijos, protección…). Comparte un versículo y hace una oración. Si dicen "mi mamá" o "mi hijo", ora por esa persona.
- **Preguntas:** cómo orar, cómo aceptar a Jesús, si es real, horarios de la iglesia y más.
- **Saludos:** saluda por su nombre y por el país o ciudad si lo escriben.
- **Cuando hay calma:** predica el sermón actual parte por parte, o comparte un valor bíblico con su versículo.
- **Interacción:** cada pocas respuestas invita al público a comentar, compartir o escribir nombres para orar.
- **Trivia bíblica:** de vez en cuando hace una pregunta bíblica. El primero que acierta en los comentarios recibe un saludo; si nadie acierta en 40 segundos, dice la respuesta.
- **Contenido:** 20 temas, 67 versículos, 29 oraciones, 14 preguntas frecuentes, 16 valores, 16 trivias y 10 sermones.
- **Crisis:** si alguien habla de quitarse la vida, responde con cariño y le pide buscar ayuda de inmediato. En el panel puedes poner una línea de ayuda de tu país.
- Ignora los insultos y los enlaces.

Desde el panel puedes **predicar ya**, **elegir sermón**, **pausar**, **callarlo**, **hacerle decir algo** o **responder un comentario concreto**. También puedes **crear y editar sermones** sin tocar código.

Para agregar temas, versículos u oraciones, edita `data/conocimiento.json`. Los versículos están **parafraseados**; si quieres, cámbialos por el texto exacto de tu traducción favorita.

## 6b. Animaciones del escenario

- **Siempre:** las luces barren el escenario, la cruz late y brilla, y la pantalla LED tiene un destello que la cruza. Hay partículas de luz flotando y un halo detrás del pastor.
- **Al empezar:** las luces se encienden poco a poco.
- **Cuando habla:** el halo se intensifica y las luces se encienden por completo.
- **Cuando ora:** el escenario se vuelve dorado y cálido, y las partículas de luz suben más rápido.
- **Regalos:** lluvia de confeti, un destello dorado y la cruz brilla con fuerza.
- **Seguidores y compartidos:** chispas de colores.
- **Amén y alabanzas:** las palabras del público suben flotando por la pantalla.
- **Trivia:** aparece el letrero "TRIVIA BÍBLICA" con una barra de tiempo de 40 segundos, y hay confeti para quien acierta.
- **Likes:** corazones que suben.

## 7. La voz

La voz la pone el dispositivo donde está abierto el escenario. En **panel → Voz** eliges entre las voces en español disponibles y ajustas velocidad y tono. En Windows y Android suelen venir voces masculinas en español. Si no aparece ninguna, instala una en la configuración del sistema.

## 8. IA para casos especiales (opcional)

En **panel → IA para casos especiales**, activa la casilla y pega una API key de Claude (https://console.anthropic.com).

La IA solo responde cuando el cerebro propio no sabe qué decir: preguntas que no reconoce o comentarios largos que no encajan en ningún tema. Los regalos, las oraciones, las crisis y los sermones siguen saliendo del cerebro propio. Si la IA falla o tarda más de 9 segundos, responde el cerebro propio. Como entra pocas veces, el gasto es bajo.

## Avisos importantes

- La conexión con TikTok **no es oficial**. Puede fallar si TikTok cambia algo; se actualiza con `npm update`.
- Si el pastor es una persona virtual o un avatar, activa en TikTok la etiqueta de **contenido generado por IA** y dilo en la descripción. Si alguien le pregunta, el pastor responde que es un pastor virtual.
- Graba o usa solo videos de personas que hayan dado su permiso.
- El pastor no pide dinero ni promete curaciones.
