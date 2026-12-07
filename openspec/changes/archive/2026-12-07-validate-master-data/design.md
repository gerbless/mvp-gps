## Context

`createVehicle` y `updateVehicle` comparten `problem()`: la patente debe tener una letra o un número y no pasar de 20 caracteres. La base impone el índice único normalizado y que la patente tenga al menos un alfanumérico. El teléfono se valida en la base (`^\+[1-9][0-9]{7,14}$`, en `update_own_profile`, `admin_update_user` y el alta) y la función de alta responde con un mensaje que pide el formato internacional. Los tres formularios con teléfono (`onboard-form`, `profile-form`, `edit-user-form`) usan `type="tel"` sin patrón.

## Decisions

- **El formato de patente vive en una función pura** (`lib/vehicles/plate.ts`): `normalizePlate(text)` recorta, pasa a mayúsculas y devuelve `null` si hay caracteres fuera de letras, dígitos, espacios, puntos y guiones, o si sin separadores no tiene entre 5 y 8 caracteres. Es una regla de aplicación, no de la base: así no se rompen datos existentes ni hace falta migración, y el índice único normalizado sigue decidiendo los repetidos. No se impone un formato chileno estricto porque el MVP recibe patentes antiguas, nuevas, de semirremolques y de tolerancia.
- **El teléfono se normaliza antes de enviar, no en la base.** `normalizePhone(text)` quita espacios, guiones, puntos y paréntesis; convierte un prefijo `00` en `+`; antepone `+56` a un móvil chileno de 9 dígitos que empieza con 9 y `+` a uno de 11 dígitos que empieza con `569`; y deja igual todo lo demás, incluido un número con `+` de otro país. Lo que no se reconoce se envía tal cual, de modo que la regla de la base y su mensaje siguen siendo la autoridad. El valor que vuelve al formulario tras un error es el que la persona escribió, no el normalizado. Un valor vacío sigue vacío: el perfil lo permite salvo para conductores.
- **Un solo lugar.** `lib/phone.ts` lo usan las tres acciones (alta, perfil, edición) y el patrón del cliente sale de la misma definición, para que no se desalineen.
- **Ayuda en el cliente.** Los campos llevan `pattern` y `title`. El patrón del teléfono es holgado (dígitos, `+`, espacios, guiones, puntos y paréntesis, de 8 a 20 caracteres) porque la normalización hace el resto; el de la patente refleja la regla: 5 a 8 letras o dígitos con separadores opcionales. El navegador solo guía: el servidor vuelve a validar.
- **Mensajes.** El de patente pasa a decir qué se espera («Ingresa una patente de 5 a 8 letras o números, por ejemplo AB-1234 o ABCD12»). El de teléfono se mantiene.

## Risks

- Una patente existente que no cumpla el formato nuevo sigue en la base y se puede ver; solo se rechazaría al editarla. Como los separadores no cuentan, los casos reales (`AB-1234`, `ABCD12`, `AB 1234`) pasan.
- La normalización no debe inventar números: solo antepone `+56` a un móvil chileno inequívoco; el resto lo decide la base.
- El `pattern` de HTML no sustituye al servidor; las pruebas del servidor cubren cada regla por sí solas.
