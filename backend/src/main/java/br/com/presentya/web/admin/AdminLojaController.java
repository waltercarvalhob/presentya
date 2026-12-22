package br.com.presentya.web.admin;

import br.com.presentya.domain.Usuario;
import br.com.presentya.dto.AdminDtos.AlterarUsuarioRequest;
import br.com.presentya.dto.AuthDtos.NovoUsuarioRequest;
import br.com.presentya.dto.AuthDtos.UsuarioDTO;
import br.com.presentya.dto.AdminDtos.EditarUsuarioRequest;
import br.com.presentya.repository.PedidoRepository;
import br.com.presentya.repository.UsuarioRepository;
import br.com.presentya.service.AuthService;
import br.com.presentya.service.ConfiguracaoService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Somente ADMIN: usuários/perfis e dados da loja. */
@RestController
@RequestMapping("/api/admin")
public class AdminLojaController {
    private final UsuarioRepository usuarios;
    private final ConfiguracaoService config;
    private final AuthService auth;
    private final PedidoRepository pedidos;

    public AdminLojaController(UsuarioRepository usuarios, ConfiguracaoService config, AuthService auth, PedidoRepository pedidos) {
        this.usuarios = usuarios;
        this.pedidos = pedidos;
        this.config = config;
        this.auth = auth;
    }

    @GetMapping("/usuarios")
    public List<UsuarioDTO> usuarios() {
        return usuarios.findAllByOrderByNomeAsc().stream().map(UsuarioDTO::de).toList();
    }

    @PostMapping("/usuarios")
    @ResponseStatus(HttpStatus.CREATED)
    public UsuarioDTO cadastrar(@Valid @RequestBody NovoUsuarioRequest req) {
        return auth.cadastrar(req);
    }

    @PatchMapping("/usuarios/{id}")
    @Transactional
    public UsuarioDTO alterar(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id,
                              @RequestBody AlterarUsuarioRequest req) {
        if (id.equals(Long.valueOf(jwt.getSubject()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Você não pode alterar o próprio perfil de acesso");
        }
        Usuario u = usuarios.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuário não encontrado"));
        if (req.perfil() != null) u.setPerfil(req.perfil());
        if (req.ativo() != null) u.setAtivo(req.ativo());
        return UsuarioDTO.de(usuarios.save(u));
    }

    @PutMapping("/usuarios/{id}")
    public UsuarioDTO editar(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id, @Valid @RequestBody EditarUsuarioRequest req) {
        return auth.editar(id, req, id.equals(Long.valueOf(jwt.getSubject())));
    }

    /** Exclui a conta. Quem já tem pedidos não pode ser excluído (o histórico de vendas fica): use Desativar. */
    @DeleteMapping("/usuarios/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void excluir(@AuthenticationPrincipal Jwt jwt, @PathVariable Long id) {
        if (id.equals(Long.valueOf(jwt.getSubject()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Você não pode excluir a própria conta");
        }
        Usuario u = usuarios.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuário não encontrado"));
        long qtd = pedidos.countByUsuarioId(id);
        if (qtd > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, u.getNome() + " tem " + qtd
                    + (qtd == 1 ? " pedido" : " pedidos") + " e não pode ser excluído(a), para não perder o histórico de vendas. Use Desativar.");
        }
        usuarios.delete(u);
    }

    @GetMapping("/configuracoes")
    public Map<String, String> configuracoes() {
        return config.todas();
    }

    @PutMapping("/configuracoes")
    public Map<String, String> salvar(@RequestBody Map<String, String> valores) {
        return config.salvar(valores);
    }
}
