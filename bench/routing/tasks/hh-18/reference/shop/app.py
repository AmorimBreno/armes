from .clock import Clock
from .events import Outbox
from .http import App
from .inventory import Inventory
from .orders import OrderService
from .payments import LocalGateway, Payments
from .store import Store


def build_app(clock=None, gateway=None, stock=None):
    clock = clock or Clock()
    store = Store(stock)
    gateway = gateway or LocalGateway()
    orders = OrderService(store, Inventory(store), Payments(store, gateway), Outbox(store, clock))
    app = App(orders, clock)
    app.store = store
    app.clock = clock
    app.gateway = gateway
    return app
