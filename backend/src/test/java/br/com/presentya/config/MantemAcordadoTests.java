package br.com.presentya.config;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalTime;
import org.junit.jupiter.api.Test;

class MantemAcordadoTests {
    @Test
    void horarioAteMeiaNoite() {
        var m = new MantemAcordado(true, "https://api.exemplo", "07:00", "00:00");
        assertFalse(m.dentroDoHorario(LocalTime.of(6, 59)));
        assertTrue(m.dentroDoHorario(LocalTime.of(7, 0)));
        assertTrue(m.dentroDoHorario(LocalTime.of(23, 59)));
        assertFalse(m.dentroDoHorario(LocalTime.of(0, 0)));
    }

    @Test
    void horarioNoMesmoDia() {
        var m = new MantemAcordado(true, "https://api.exemplo", "09:00", "22:00");
        assertTrue(m.dentroDoHorario(LocalTime.of(21, 59)));
        assertFalse(m.dentroDoHorario(LocalTime.of(22, 0)));
        assertFalse(m.dentroDoHorario(LocalTime.of(8, 0)));
    }
}
