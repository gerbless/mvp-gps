## ADDED Requirements

### Requirement: Un sitio no cambia de cliente
Un sitio SHALL pertenecer al mismo cliente durante toda su vida, porque solicitudes y viajes lo referencian.

#### Scenario: Cambiar el cliente de un sitio
- **WHEN** se intenta actualizar el cliente de un sitio, también con SQL directo
- **THEN** la base lo rechaza y el sitio conserva su cliente

#### Scenario: Actualizar otros datos del sitio
- **WHEN** se actualiza el nombre, la dirección o las coordenadas de un sitio sin tocar su cliente
- **THEN** se acepta
