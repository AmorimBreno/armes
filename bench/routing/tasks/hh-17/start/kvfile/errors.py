class FormatError(ValueError):
    """Conteúdo que não obedece ao formato kv1."""


class CorruptFile(FormatError):
    """Arquivo no disco inválido (carrega o caminho)."""

    def __init__(self, path, reason):
        super().__init__(f"{path}: {reason}")
        self.path = path
        self.reason = reason
