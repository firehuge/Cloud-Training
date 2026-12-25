import json


def main(event, context):
    # Lambda has already received the messages. If this function raises, they go back to the queue.
    for record in event["Records"]:
        order = json.loads(record["body"])
        print(f"processed order {order['id']}: {order.get('qty', 1)} x {order['item']}")
