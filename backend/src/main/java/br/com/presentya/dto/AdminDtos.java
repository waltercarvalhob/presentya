package br.com.presentya.dto;

import br.com.presentya.domain.Perfil;
import br.com.presentya.dto.PedidoDtos.PedidoDTO;
import java.math.BigDecimal;
import java.util.List;

public final class AdminDtos {
    private AdminDtos() {}

    public record AlterarUsuarioRequest(Perfil perfil, Boolean ativo) {}

    /** Edição completa pelo administrador. Nova senha em branco mantém a atual. */
    public record EditarUsuarioRequest(
            @jakarta.validation.constraints.NotBlank(message = "Informe o nome") @jakarta.validation.constraints.Size(max = 120) String nome,
            @jakarta.validation.constraints.NotBlank(message = "Informe o e-mail") @jakarta.validation.constraints.Email(message = "E-mail inválido")
            @jakarta.validation.constraints.Size(max = 160) String email,
            @jakarta.validation.constraints.Size(max = 30) String telefone,
            @jakarta.validation.constraints.NotNull(message = "Escolha o perfil") Perfil perfil,
            Boolean ativo,
            @jakarta.validation.constraints.Size(max = 72, message = "A senha deve ter até 72 caracteres") String novaSenha) {}

    public record DashboardDTO(long produtosAtivos, long aguardandoPagamento, long pagos, long emProducao,
                               long enviados, long clientes, BigDecimal faturamento, List<PedidoDTO> ultimosPedidos) {}
}
