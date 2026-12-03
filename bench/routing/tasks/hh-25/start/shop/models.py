from dataclasses import dataclass, field


class OutOfStock(Exception):
    def __init__(self, sku):
        super().__init__(f"out of stock: {sku}")
        self.sku = sku


@dataclass
class Order:
    id: int
    lines: list = field(default_factory=list)
    total: int = 0
    status: object = None
